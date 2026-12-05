<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Button as VanButton, showConfirmDialog, showDialog } from 'vant';
import { getData } from '../../../data';
import { useAuth } from '../../auth/store';
import { useResource } from '../../../shared/composables/resource';
import PageState from '../../../shared/components/PageState.vue';
import InsuranceRequirementCard from '../../../shared/components/InsuranceRequirementCard.vue';
import RegistrationResult from '../../../shared/components/RegistrationResult.vue';
import StatusBadge from '../../../shared/components/StatusBadge.vue';
import { beijing } from '../../../shared/time';
import { appError } from '../../../shared/errors';
import { registrationWindowMessage } from '../../../shared/registration-window';
const id = String(useRoute().params.activityId);
const auth = useAuth();
const h5 = __H5__;
let active = true;
const now = ref(Date.now());
let registrationTimer: ReturnType<typeof setTimeout> | undefined;
const actionError = ref('');
const pending = ref(false);
const { data, loading, error, load } = useResource(async () => {
  const [activity, result, insurance] = await Promise.all([
    getData().activities.getDetail(id),
    getData().activities.getMyParticipationContext(id),
    getData().insurance.getEligibilityForActivity(id),
  ]);
  return { activity, result, insurance };
});
const activity = computed(() => data.value?.activity);
const windowBlock = computed(() =>
  h5 && activity.value
    ? registrationWindowMessage(
        activity.value.registrationDeadline,
        activity.value.endAt,
        now.value,
      )
    : undefined,
);
const invitation = computed(() => {
  const invite = activity.value?.registrationInvite;
  return invite && !windowBlock.value && Date.parse(invite.expiresAt) > now.value
    ? invite
    : undefined;
});
const registrationMessage = computed(() => {
  const current = activity.value;
  if (!current) return undefined;
  if (windowBlock.value) return windowBlock.value;
  if (current.registration.state !== 'allowed') return current.registration.reason;
  if (current.registrationInvite && !invitation.value && !current.publicRegistrationOpen)
    return '邀请已过期，请联系活动负责人。';
  return undefined;
});
const displayedPhase = computed(() => {
  const current = activity.value;
  if (current?.phase !== 'open') return current?.phase ?? 'published';
  if (h5 && now.value > Date.parse(current.endAt)) return 'ended';
  return registrationMessage.value ? 'closed' : 'open';
});
function updateRegistrationTime() {
  clearTimeout(registrationTimer);
  now.value = Date.now();
  const current = activity.value;
  if (!h5 || !current || current.registration.state !== 'allowed') return;
  const deadlines = [Date.parse(current.endAt) + 1];
  if (current.registrationDeadline) deadlines.push(Date.parse(current.registrationDeadline) + 1);
  if (current.registrationInvite) deadlines.push(Date.parse(current.registrationInvite.expiresAt));
  const next = Math.min(...deadlines.filter((deadline) => deadline > now.value));
  if (Number.isFinite(next))
    registrationTimer = setTimeout(updateRegistrationTime, Math.min(next - now.value, 2 ** 31 - 1));
}
watch(activity, updateRegistrationTime);
onMounted(() => {
  if (h5) document.addEventListener('visibilitychange', updateRegistrationTime);
  void load();
});
onUnmounted(() => {
  active = false;
  clearTimeout(registrationTimer);
  if (h5) document.removeEventListener('visibilitychange', updateRegistrationTime);
});
async function cancel() {
  if (pending.value) return;
  pending.value = true;
  actionError.value = '';
  const epoch = auth.epoch;
  try {
    await showConfirmDialog({
      title: '取消本次报名',
      message: h5
        ? '取消后仍保留历史结果。请核对活动与场次，确定取消本次报名？'
        : '取消后仍保留历史结果。请核对活动与场次，确定取消本次演示报名？',
    });
  } catch {
    pending.value = false;
    return;
  }
  if (!active || !auth.ready || auth.epoch !== epoch) {
    pending.value = false;
    return;
  }
  try {
    await getData().registrations.cancel(id);
    if (!active || auth.epoch !== epoch) return;
    await load();
  } catch (e) {
    if (!active || auth.epoch !== epoch) return;
    actionError.value = appError(e).message;
  } finally {
    pending.value = false;
  }
}
function share() {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '/activities/' + encodeURIComponent(id);
  void showDialog({ title: '本站活动链接', message: url.toString() });
}
</script>
<template>
  <div class="page">
    <page-state :loading="loading" :error="error" @retry="load"
      ><template v-if="data">
        <section class="detail-hero" aria-labelledby="activity-detail-title">
          <div class="detail-kicker">
            <span class="detail-type">{{ data.activity.type }}</span><status-badge>{{
              {
                published: '已发布',
                open: data.activity.publicRegistrationOpen || !invitation ? '开放报名' : '受邀报名',
                closed: '报名截止',
                ended: '已结束',
                cancelled: '已取消',
              }[displayedPhase]
            }}</status-badge>
          </div>
          <h1 id="activity-detail-title">{{ data.activity.title }}</h1>
          <p class="hero-summary">{{ data.activity.summary }}</p>
          <dl class="hero-facts">
            <div>
              <dt>时间</dt>
              <dd>{{ beijing(data.activity.startAt) }} 至 {{ beijing(data.activity.endAt) }}</dd>
            </div>
            <div>
              <dt>地点</dt>
              <dd>{{ data.activity.location }}</dd>
            </div>
            <div v-if="data.activity.registrationDeadline && !data.activity.historical">
              <dt>报名截止</dt>
              <dd>{{ beijing(data.activity.registrationDeadline) }}</dd>
            </div>
          </dl>
        </section>
        <p v-if="data.activity.historical" class="notice">
          普通活动详情受限，当前展示本人历史安全摘要。活动结束不等于已完成正式认定。
        </p>
        <registration-result
          v-if="data.result"
          class="registration-relation"
          :result="data.result"
          :activity-sessions="data.activity.sessions"
          links
        />
        <section class="panel schedule-panel">
          <div class="section-heading">
            <span class="section-label">时间安排</span>
            <h2>场次与岗位</h2>
          </div>
          <div v-for="s in data.activity.sessions" :key="s.id" class="session-row">
            <h3>{{ s.name }}</h3>
            <p class="muted session-time">{{ beijing(s.startAt) }} 至 {{ beijing(s.endAt) }}</p>
            <router-link
              v-if="
                h5 &&
                data.result?.status === 'submitted' &&
                data.result.serverStatus !== 'reject' &&
                !data.activity.historical
              "
              :to="{ name: 'attendance', params: { activityId: id, sessionId: s.id } }"
              class="text-button"
              >查看本场次考勤</router-link
            >
            <p v-if="s.location" class="muted">场次地点：{{ s.location }}</p>
            <p class="session-positions">
              {{
                s.positions.length ? s.positions.map((x) => x.name).join('、') : '本场次不分岗位'
              }}
            </p>
          </div>
        </section>
        <insurance-requirement-card :eligibility="data.insurance" :activity-id="id" />
        <section class="panel requirements-panel">
          <div class="section-heading">
            <span class="section-label">参加前确认</span>
            <h2>参与要求</h2>
          </div>
          <p class="long-text">{{ data.activity.description }}</p>
          <button class="text-button" @click="share">查看本站分享链接</button>
        </section>
        <div class="action-bar detail-actions">
          <p v-if="actionError" class="error action-hint" role="alert">{{ actionError }}</p>
          <p v-if="registrationMessage" class="notice action-hint">
            {{ registrationMessage }}
          </p>
          <p v-else-if="data.insurance.status !== 'eligible'" class="notice action-hint">
            请先处理上方保险条件，再继续报名。
          </p>
          <p
            v-if="
              data.activity.publicRegistrationOpen &&
              !registrationMessage &&
              data.activity.registrationInviteReason
            "
            class="notice action-hint"
          >
            {{ data.activity.registrationInviteReason }}
          </p>
          <template v-if="data.result?.status === 'submitted'"
            ><van-button type="primary" to="/my/activities">查看我的活动</van-button
            ><van-button
              v-if="data.result.canEdit"
              :to="{ name: 'register', params: { activityId: id } }"
              >修改报名</van-button
            ><button
              v-if="data.result.canCancel"
              class="text-button danger-button"
              :disabled="pending"
              @click="cancel"
            >
              {{ pending ? '正在取消…' : '取消报名' }}
            </button></template
          ><template v-else
            ><van-button
              v-if="data.activity.publicRegistrationOpen || !invitation"
              type="primary"
              :disabled="Boolean(registrationMessage) || data.insurance.status !== 'eligible'"
              :to="{ name: 'register', params: { activityId: id } }"
              >报名参加</van-button
            ><van-button
              v-if="invitation"
              :type="data.activity.publicRegistrationOpen ? 'default' : 'primary'"
              :disabled="data.insurance.status !== 'eligible'"
              :to="{ name: 'register-invitation', params: { activityId: id } }"
              >接受邀请</van-button
            ></template
          >
        </div>
      </template></page-state
    >
  </div>
</template>
