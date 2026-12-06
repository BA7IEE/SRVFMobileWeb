<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Button as VanButton, showConfirmDialog } from 'vant';
import { getData } from '../../../data';
import { useResource } from '../../../shared/composables/resource';
import { ActivityNotFoundError, appError } from '../../../shared/errors';
import { beijing } from '../../../shared/time';
import { LocationAdapter } from '../../../platform/location';
import type { LocationResult } from '../../../platform/location';
import type { PunchReceipt, PunchIntent } from '../../../data/models';
import PageState from '../../../shared/components/PageState.vue';
import ScannerPanel from '../../../shared/components/ScannerPanel.vue';
import CredentialPopup from '../../../shared/components/CredentialPopup.vue';
import { onSessionCleanup, onBackgroundCleanup } from '../../../shared/storage';
const route = useRoute();
const mock = __MOCK__ && !!getData().controls;
const id = String(route.params.activityId);
const sessionId = String(route.params.sessionId);
const { data, loading, error, load } = useResource(async () => {
  const { activities, attendance } = getData();
  let activity;
  try {
    activity = await activities.getDetail(id);
  } catch (error) {
    if (!(error instanceof ActivityNotFoundError) || !attendance.getMyHiddenSession) throw error;
    const hidden = await attendance.getMyHiddenSession(id, sessionId);
    if (!hidden) throw error;
    return {
      activity: { title: hidden.title },
      session: { name: null, locationRequired: null },
      state: hidden.state,
    };
  }
  const session = activity.sessions.find((s) => s.id === sessionId);
  if (!session) throw new Error('unknown session');
  return { activity, session, state: await attendance.getMyState(id, sessionId) };
});
const busy = ref(false);
const message = ref('');
const receipt = ref<PunchReceipt>();
const show = ref(false);
const memberCode = ref<string>();
const location = ref<LocationResult>();
const locator = new LocationAdapter();
const intent = ref<PunchIntent>();
const unknown = ref(false);
const locating = ref(false);
const memberLoading = ref(false);
let active = true;
let deviceGeneration = 0;
let punchInFlight = false;
const actionName = computed(() => (data.value?.state.next === 'check_out' ? '签退' : '签到'));
const hasPastAttendance = computed(() => {
  const state = data.value?.state;
  return (
    state && !state.present && (state.hasHistory === true || receipt.value?.action === 'check_out')
  );
});
const waitMs = computed(() => {
  const state = data.value?.state;
  return state?.next === 'check_out' && state.checkOutAllowedAt
    ? Math.max(0, Date.parse(state.checkOutAllowedAt) - Date.parse(state.serverTime))
    : 0;
});
const wait = computed(() => waitMs.value > 0);
const earliestCheckout = computed(() => {
  const at = data.value?.state.checkOutAllowedAt;
  if (!at) return '';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(Math.ceil(Date.parse(at) / 1000) * 1000);
});
const scanBlocked = computed(() => (!mock && wait.value) || loading.value || !!error.value);
let autoRefreshedAt: number | undefined;
watch(data, (snapshot, _previous, onCleanup) => {
  if (mock || !snapshot?.state.checkOutAllowedAt || !wait.value) return;
  const deadline = Date.parse(snapshot.state.checkOutAllowedAt);
  if (deadline === autoRefreshedAt) return;
  // Only a fresh server response can unlock scanning. Don't keep retrying the same deadline.
  const timer = window.setTimeout(() => {
    if (!active || loading.value || error.value) return;
    autoRefreshedAt = deadline;
    void load();
  }, waitMs.value);
  onCleanup(() => window.clearTimeout(timer));
});
onMounted(() => void load());
const unregister = onSessionCleanup(() => {
  active = false;
  deviceGeneration++;
  locator.cancel();
  intent.value = undefined;
  memberCode.value = undefined;
});
const unregisterBackground = onBackgroundCleanup(() => {
  if (punchInFlight) unknown.value = true;
  deviceGeneration++;
  locator.cancel();
  locating.value = false;
  memberLoading.value = false;
  memberCode.value = undefined;
  show.value = false;
  location.value = undefined;
});
onUnmounted(() => {
  active = false;
  deviceGeneration++;
  locator.cancel();
  unregister();
  unregisterBackground();
});
async function requestLocation() {
  if (locating.value || busy.value || data.value?.session.locationRequired !== true) return;
  locating.value = true;
  const generation = deviceGeneration;
  message.value = '正在获取位置…';
  const mode = getData().controls?.deviceScenario('location');
  const result: LocationResult =
    mode === 'denied' || mode === 'timeout' || mode === 'unavailable'
      ? { state: mode }
      : await locator.get(true);
  if (!active || generation !== deviceGeneration) return;
  locating.value = false;
  location.value = result;
  message.value = (
    {
      success: '定位已获取，仅用于本次本地测试，不会上报',
      denied: '定位权限被拒绝，请联系现场负责人',
      timeout: '定位超时，请重试或联系现场负责人',
      unavailable: '定位不可用',
      cancelled: '定位已取消',
      'not-required': '本场次不要求定位',
    } as Record<string, string>
  )[location.value.state]!;
}
async function scan(credential: string) {
  if (!active || busy.value || !data.value || unknown.value || scanBlocked.value) return;
  busy.value = true;
  message.value = '';
  const snapshot = data.value;
  const generation = deviceGeneration;
  const action = snapshot.state.next;
  try {
    await showConfirmDialog({
      title: `确认本场次${actionName.value}${mock ? '（演示）' : ''}`,
      message: `${snapshot.activity.title}\n${snapshot.session.name ?? '场次名称暂不可读'}\n不会产生正式时长或贡献。`,
    });
  } catch {
    busy.value = false;
    return;
  }
  if (!active) return;
  if (generation !== deviceGeneration || data.value !== snapshot || scanBlocked.value) {
    busy.value = false;
    message.value = '页面状态已变化，请重新读取考勤状态后再核对';
    return;
  }
  if (snapshot.session.locationRequired === null) {
    message.value = '场次定位策略未知，请联系负责人';
    busy.value = false;
    return;
  }
  if (snapshot.session.locationRequired && location.value?.state !== 'success') {
    message.value = '需先取得本次位置，不能伪造坐标';
    busy.value = false;
    return;
  }
  intent.value = {
    activityId: id,
    sessionId,
    key: crypto.randomUUID(),
    credential,
    action,
    ...(snapshot.session.locationRequired && location.value?.state === 'success'
      ? { location: location.value.coords }
      : {}),
  };
  punchInFlight = true;
  try {
    const result = await getData().attendance.submitPunch(intent.value);
    if (!active || generation !== deviceGeneration) return;
    receipt.value = result;
    intent.value = undefined;
    location.value = undefined;
    await load();
  } catch (e) {
    if (!active) return;
    const err = appError(e);
    message.value = err.message;
    unknown.value = err.kind === 'result-unknown';
  } finally {
    punchInFlight = false;
    busy.value = false;
  }
}
async function member() {
  if (memberLoading.value) return;
  memberLoading.value = true;
  const generation = deviceGeneration;
  try {
    const code = await getData().attendance.getMemberCredential();
    if (active && generation === deviceGeneration) {
      memberCode.value = code;
      show.value = true;
    }
  } catch (e) {
    if (active && generation === deviceGeneration) message.value = appError(e).message;
  } finally {
    if (active && generation === deviceGeneration) memberLoading.value = false;
  }
}
const example = mock
  ? () => getData().controls!.scanExample(id, sessionId, data.value!.state.next)
  : undefined;
</script>
<template>
  <div class="page member-detail-page attendance-page">
    <page-state :loading="loading" :error="error" @retry="load"
      ><template v-if="data"
        ><div class="member-detail-head onsite-intro">
          <p>{{ data.session.name ?? '场次名称暂不可读' }}</p>
          <h1>{{ data.activity.title }}</h1>
          <p v-if="'startAt' in data.session">
            {{ beijing(data.session.startAt) }} 至 {{ beijing(data.session.endAt) }}
          </p>
          <p v-if="'location' in data.session && data.session.location">
            {{ data.session.location }}
          </p>
        </div>
        <section class="attendance-status" :data-present="data.state.present">
          <h2 v-if="receipt?.action === 'check_out' && !data.state.present">已签退</h2>
          <h2 v-else>
            {{ data.state.present ? (mock ? '当前在场（演示）' : '当前在场') : '当前不在场' }}
          </h2>
          <p v-if="earliestCheckout && data.state.present" class="muted">
            已签到。最早签退时间（北京时间）：{{ earliestCheckout }}
          </p>
          <p v-if="wait" class="muted">
            {{ mock ? '到时请重新读取，不会自动签退。' : '到时重新读取，开放后请扫场次签退码。' }}
          </p>
          <p v-if="data.session.locationRequired === null" class="muted">
            场次定位策略待确认，请联系现场负责人。
          </p>
          <van-button
            v-if="data.session.locationRequired === true"
            plain
            :loading="locating"
            :disabled="busy || locating"
            @click="requestLocation"
            >先获取本次定位</van-button
          >
        </section>
        <p v-if="unknown" class="notice" role="alert">
          打卡结果尚未确认，请重新读取考勤状态并联系负责人核对，勿重复扫码。
        </p>
        <p v-if="message" role="alert" class="error-box">{{ message }}</p>
        <scanner-panel
          class="onsite-scanner"
          :simulation="getData().controls?.deviceScenario('camera')"
          :demo-code="example"
          :disabled="busy || unknown || scanBlocked"
          :label="`扫描场次${actionName}码`"
          @recognized="scan" />
        <div v-if="receipt" class="receipt-panel member-block" role="status">
          <h2>
            {{ receipt.action === 'check_in' ? '签到' : '签退' }}已记录{{ mock ? '（演示）' : '' }}
          </h2>
          <p>{{ receipt.message }}</p>
          <p class="muted">{{ beijing(receipt.at) }}</p>
        </div>
        <section class="member-block attendance-progress" aria-labelledby="attendance-progress">
          <h2 id="attendance-progress">本场进度</h2>
          <ol>
            <li :data-reached="data.state.present || hasPastAttendance">
              <strong>{{ data.state.present ? '已签到' : '签到' }}</strong>
              <p v-if="receipt?.action === 'check_in'">{{ beijing(receipt.at) }}</p>
              <p v-else-if="!data.state.present && !hasPastAttendance">到场后扫本场签到码。</p>
            </li>
            <li :data-reached="receipt?.action === 'check_out'">
              <strong>{{ receipt?.action === 'check_out' ? '已签退' : '签退' }}</strong>
              <p v-if="receipt?.action === 'check_out'">{{ beijing(receipt.at) }}</p>
              <p v-else-if="wait">最早 {{ earliestCheckout }}。</p>
            </li>
            <li>
              <strong>工时认定</strong>
              <p v-if="hasPastAttendance">本场有考勤记录，正式时长以参与记录为准。</p>
              <router-link v-if="hasPastAttendance" class="text-button" to="/my/participation"
                >查看参与记录</router-link
              >
            </li>
          </ol>
        </section>
        <div class="attendance-secondary">
          <button class="text-button" :disabled="busy" @click="load">重新读取考勤状态</button>
          <button class="text-button member-code-link" :disabled="memberLoading" @click="member">
            出示本人成员码
          </button>
        </div>
        <p v-if="mock" class="safety-note">本页为演示，不生成正式时长或贡献。</p>
        <credential-popup
          v-model:show="show"
          :payload="memberCode"
          :official="!mock"
          title="本人成员码"
          :description="
            mock
              ? '请仅交给本活动现场负责人核验，这是本地合成凭证。'
              : '请只交给本场负责人核验，不要转发截图。'
          " /></template
    ></page-state>
  </div>
</template>

<style scoped>
.attendance-page {
  gap: 12px;
}
.onsite-intro {
  gap: 4px;
}
.onsite-intro > p:first-child {
  font-weight: 650;
}
.attendance-status {
  display: grid;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 7px;
  background: var(--srvf-member-field);
}
.attendance-status[data-present='true'] {
  background: var(--srvf-member-mint);
  color: var(--srvf-member-green);
}
.attendance-status h2 {
  font-size: 16px;
}
.attendance-status p {
  font-size: 13px;
}
.attendance-status > .van-button {
  justify-self: start;
}
.onsite-scanner {
  padding: 0 0 12px;
  border: 0;
  border-bottom: 1px solid var(--srvf-member-line);
  border-radius: 0;
  box-shadow: none;
  gap: 8px;
}
.onsite-scanner :deep(.scanner-copy .section-label) {
  display: none;
}
.onsite-scanner :deep(.scanner-copy h2) {
  font-size: 18px;
}
.onsite-scanner :deep(.scanner-copy .help) {
  font-size: 13px;
}
.onsite-scanner :deep(.scan-primary) {
  min-height: 48px;
  border-radius: 7px;
  font-size: 16px;
  --van-button-primary-background: var(--srvf-member-red);
  --van-button-primary-border-color: var(--srvf-member-red);
}
.onsite-scanner :deep(.scan-secondary) {
  padding-top: 2px;
  border-top: 0;
}
.onsite-scanner :deep(.scan-secondary .field) {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 44px;
  color: var(--srvf-navy);
  font-size: 14px;
  font-weight: 650;
}
.onsite-scanner :deep(.scan-secondary input[type='file']) {
  position: absolute;
  inset: 0;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.onsite-scanner :deep(.scan-secondary .field:focus-within) {
  outline: 2px solid var(--srvf-navy);
  outline-offset: 2px;
}
.onsite-scanner :deep(.scan-secondary .field:has(input:disabled)) {
  color: var(--srvf-member-muted);
}
.attendance-progress ol {
  padding: 0;
  margin: 10px 0 0;
  list-style: none;
}
.attendance-progress li {
  position: relative;
  margin-inline-start: 5px;
  padding: 0 0 12px 16px;
  border-inline-start: 1px solid var(--srvf-member-line);
}
.attendance-progress li::before {
  content: '';
  position: absolute;
  inset: 6px auto auto -5px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--srvf-bg-surface);
  border: 1px solid var(--srvf-member-muted);
}
.attendance-progress li[data-reached='true']::before {
  background: var(--srvf-member-green);
}
.attendance-progress li:last-child {
  border-color: transparent;
  padding-bottom: 0;
}
.attendance-progress li p {
  font-size: 13px;
  color: var(--srvf-member-muted);
}
.attendance-secondary {
  display: flex;
  flex-wrap: wrap;
  gap: 0 12px;
}
</style>
