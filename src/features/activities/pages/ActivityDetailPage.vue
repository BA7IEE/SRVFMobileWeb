<script lang="ts">
// The auth epoch survives token refresh, but changes when the login ends.
const attendanceViews = new WeakMap<
  ReturnType<typeof useAuth>,
  { epoch: number; expanded: Set<string> }
>();
</script>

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
import { activityTypeLabel } from '../activity-types';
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
const attendanceSessions = computed(() => {
  const { activity, result } = data.value ?? {};
  if (
    !activity ||
    !result ||
    result.status !== 'submitted' ||
    result.serverStatus === 'reject' ||
    activity.historical ||
    displayedPhase.value === 'ended' ||
    displayedPhase.value === 'cancelled'
  )
    return [];
  const ids = new Set(
    h5
      ? result.sessionResults
          ?.filter((session) => session.statusCode === 'allocated')
          .map((session) => session.sessionId)
      : result.sessions
          .filter((session) => session.result === 'confirmed')
          .map((session) => session.id),
  );
  return activity.sessions.filter((session) => ids.has(session.id));
});
const singleAttendance = computed(() =>
  attendanceSessions.value.length === 1 ? attendanceSessions.value[0] : undefined,
);
// Preserve only expanded activity IDs, never server-side allocations.
const savedAttendanceView = attendanceViews.get(auth);
const attendanceView =
  savedAttendanceView?.epoch === auth.epoch
    ? savedAttendanceView
    : { epoch: auth.epoch, expanded: new Set<string>() };
if (h5) attendanceViews.set(auth, attendanceView);
const showAttendanceSessions = ref(h5 && attendanceView.expanded.has(id));
function toggleAttendanceSessions() {
  showAttendanceSessions.value = !showAttendanceSessions.value;
  if (!h5) return;
  if (showAttendanceSessions.value) attendanceView.expanded.add(id);
  else attendanceView.expanded.delete(id);
}
const results = ref<HTMLElement>();
const historical = computed(
  () =>
    activity.value?.historical ||
    displayedPhase.value === 'ended' ||
    displayedPhase.value === 'cancelled',
);
const submitted = computed(() => data.value?.result?.status === 'submitted');
function attendanceRoute(sessionId: string) {
  return { name: 'attendance', params: { activityId: id, sessionId } };
}
function focusResults() {
  results.value?.focus();
  results.value?.scrollIntoView({ block: 'start' });
}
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
  <div class="page member-detail-page activity-detail-page">
    <page-state :loading="loading" :error="error" @retry="load"
      ><template v-if="data">
        <section class="member-detail-head" aria-labelledby="activity-detail-title">
          <div class="detail-kicker">
            <span class="detail-type">{{
              activityTypeLabel(data.activity.type)
            }}</span><status-badge>{{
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
          <p v-if="data.activity.summary" class="member-detail-meta">{{ data.activity.summary }}</p>
          <p v-if="singleAttendance" class="session-status">
            <status-badge tone="success">已录取</status-badge> {{ singleAttendance.name }}
          </p>
          <p v-else-if="attendanceSessions.length" class="session-status">
            <status-badge tone="success">已录取</status-badge>
            {{ attendanceSessions.length }} 个场次
          </p>
          <registration-result
            v-else-if="data.result && submitted && !historical"
            :result="{ ...data.result, sessions: [], sessionResults: undefined }"
            compact
          />
        </section>
        <section class="activity-plan" aria-label="集合安排">
          <h2>集合安排</h2>
          <dl class="hero-facts">
            <div>
              <dt>时间</dt>
              <dd>
                {{ beijing(singleAttendance?.startAt ?? data.activity.startAt) }} 至
                {{ beijing(singleAttendance?.endAt ?? data.activity.endAt) }}
              </dd>
            </div>
            <div>
              <dt>地点</dt>
              <dd>{{ singleAttendance?.location || data.activity.location }}</dd>
            </div>
            <div v-if="data.activity.registrationDeadline && !submitted && !historical">
              <dt>报名截止</dt>
              <dd>{{ beijing(data.activity.registrationDeadline) }}</dd>
            </div>
          </dl>
          <div class="detail-primary">
            <template v-if="singleAttendance">
              <van-button
                block
                class="member-action"
                type="primary"
                :to="attendanceRoute(singleAttendance.id)"
                >进入现场考勤</van-button
              >
            </template>
            <template v-else-if="attendanceSessions.length">
              <van-button
                block
                class="member-action"
                type="primary"
                aria-controls="attendance-sessions"
                :aria-expanded="showAttendanceSessions"
                @click="toggleAttendanceSessions"
                >{{ showAttendanceSessions ? '收起考勤场次' : '选择考勤场次' }}</van-button
              >
              <ul
                v-show="showAttendanceSessions"
                id="attendance-sessions"
                class="attendance-choices"
              >
                <li v-for="session in attendanceSessions" :key="session.id">
                  <router-link :to="attendanceRoute(session.id)">
                    <strong>{{ session.name }}</strong>
                    <span>{{ beijing(session.startAt) }} 至 {{ beijing(session.endAt) }}</span>
                  </router-link>
                </li>
              </ul>
            </template>
            <template v-else-if="historical">
              <van-button v-if="data.result" block type="primary" to="/my/participation"
                >查看参与记录</van-button
              >
            </template>
            <template v-else-if="submitted">
              <van-button block class="member-action" type="primary" @click="focusResults"
                >查看场次结果</van-button
              >
            </template>
            <template v-else-if="data.result?.status === 'cancelled' && registrationMessage">
              <van-button block class="member-action" type="primary" to="/my/activities"
                >查看我的活动记录</van-button
              >
            </template>
            <template v-else>
              <p v-if="registrationMessage" class="notice">{{ registrationMessage }}</p>
              <p v-else-if="data.insurance.status !== 'eligible'" class="notice">
                请先处理下方保险条件，再继续报名。
              </p>
              <van-button
                v-if="invitation"
                block
                class="member-action"
                type="primary"
                :disabled="data.insurance.status !== 'eligible'"
                :to="{ name: 'register-invitation', params: { activityId: id } }"
                >接受邀请</van-button
              >
              <van-button
                v-if="data.activity.publicRegistrationOpen || (!h5 && !invitation)"
                block
                class="member-action"
                :type="invitation ? 'default' : 'primary'"
                :disabled="Boolean(registrationMessage) || data.insurance.status !== 'eligible'"
                :to="{ name: 'register', params: { activityId: id } }"
                >报名参加</van-button
              >
              <p
                v-if="data.activity.registrationInviteReason && !registrationMessage"
                class="notice"
              >
                {{ data.activity.registrationInviteReason }}
              </p>
            </template>
          </div>
        </section>
        <p v-if="data.activity.historical" class="notice">
          普通活动详情受限，当前展示本人历史安全摘要。活动结束不等于已完成正式认定。
        </p>
        <div v-if="data.result" ref="results" tabindex="-1" class="detail-results">
          <registration-result
            class="registration-relation member-block"
            :result="data.result"
            :activity-sessions="data.activity.sessions"
          />
        </div>
        <section class="panel schedule-panel member-block">
          <div class="section-heading">
            <h2>场次与岗位</h2>
          </div>
          <div v-for="s in data.activity.sessions" :key="s.id" class="session-row">
            <h3>{{ s.name }}</h3>
            <p class="muted session-time">{{ beijing(s.startAt) }} 至 {{ beijing(s.endAt) }}</p>
            <p v-if="s.location" class="muted">场次地点：{{ s.location }}</p>
            <p class="session-positions">
              {{
                s.positions.length ? s.positions.map((x) => x.name).join('、') : '本场次不分岗位'
              }}
            </p>
          </div>
        </section>
        <insurance-requirement-card
          :eligibility="data.insurance"
          :activity-id="id"
          class="member-block"
        />
        <section class="panel requirements-panel member-block">
          <div class="section-heading">
            <h2>参与要求</h2>
          </div>
          <p class="long-text">{{ data.activity.description }}</p>
          <button class="text-button" @click="share">查看本站分享链接</button>
        </section>
        <div v-if="submitted" class="detail-secondary">
          <p v-if="actionError" class="error action-hint" role="alert">{{ actionError }}</p>
          <van-button
            v-if="data.result?.canEdit"
            :to="{ name: 'register', params: { activityId: id } }"
            >修改报名</van-button
          >
          <button
            v-if="data.result?.canCancel"
            class="text-button danger-button"
            :disabled="pending"
            @click="cancel"
          >
            {{ pending ? '正在取消…' : '取消报名' }}
          </button>
        </div>
      </template></page-state
    >
  </div>
</template>

<style scoped>
.activity-plan {
  display: grid;
  gap: 8px;
}
.activity-plan h2 {
  font-size: 18px;
}
.detail-kicker {
  justify-content: flex-start;
  gap: 8px;
}
.detail-type {
  color: var(--srvf-member-muted);
}
.hero-facts {
  border: 0;
}
.hero-facts > div {
  grid-template-columns: 66px minmax(0, 1fr);
  gap: 8px;
  margin: 0;
  padding: 7px 0;
  border-top: 1px solid var(--srvf-member-line);
}
.hero-facts dd {
  color: var(--srvf-member-ink);
}
.hero-facts dt {
  color: var(--srvf-member-muted);
}
.schedule-panel .session-row {
  gap: 3px;
  padding-top: 9px;
}
.schedule-panel .session-row + .session-row {
  margin-top: 4px;
}
.schedule-panel .session-row h3 {
  font-size: 16px;
}
.session-positions {
  font-weight: 550;
}
.detail-primary {
  display: grid;
  gap: var(--srvf-space-xs);
}

.detail-primary:empty {
  display: none;
}

.session-status {
  overflow-wrap: anywhere;
}

.attendance-choices {
  display: grid;
  gap: var(--srvf-space-xxs);
  margin: 0;
  padding: 0;
  list-style: none;
}

.attendance-choices a {
  display: grid;
  gap: var(--srvf-space-xxs);
  padding: var(--srvf-space-xs);
  border-radius: var(--srvf-radius-control);
  background: var(--srvf-tint-info);
  color: var(--srvf-member-ink);
  min-height: 44px;
  overflow-wrap: anywhere;
}

.attendance-choices span {
  color: var(--srvf-fg-muted);
  font-size: var(--srvf-text-sm);
}

.detail-results {
  scroll-margin-top: calc(var(--srvf-header-height) + var(--srvf-space-md));
}

.detail-secondary {
  display: grid;
  justify-items: start;
  gap: var(--srvf-space-xs);
}
</style>
