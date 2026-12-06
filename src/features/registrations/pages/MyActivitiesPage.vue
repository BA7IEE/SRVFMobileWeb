<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Icon as VanIcon } from 'vant';
import { beijing } from '../../../shared/time';
import { getData } from '../../../data';
import type { RegistrationResult as ActivityRegistration } from '../../../data/models';
import { useResource } from '../../../shared/composables/resource';
import RegistrationResult from '../../../shared/components/RegistrationResult.vue';
import PageState from '../../../shared/components/PageState.vue';
import StatusBadge from '../../../shared/components/StatusBadge.vue';
import ActivityFeedbackPanel from '../../activities/components/ActivityFeedbackPanel.vue';
const filters = [
  { key: 'all', label: '全部' },
  { key: 'upcoming', label: '待开始' },
  { key: 'ongoing', label: '进行中' },
  { key: 'ended', label: '已结束' },
] as const;
const view = ref<(typeof filters)[number]['key']>('all');
const keyword = ref('');
const filtersOpen = ref(false);
const day = ref('');
const startDay = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});
function startTime(row: ActivityRegistration) {
  return row.schedule ? Date.parse(row.schedule.startAt) : Infinity;
}
function dayOf(row: ActivityRegistration) {
  return row.schedule ? startDay.format(new Date(row.schedule.startAt)) : '时间待确认';
}
const dayOfWeek = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  weekday: 'short',
});
const dayNumber = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai',
  day: '2-digit',
});
const monthHeading = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: 'long',
});
function endsOnStartDay(schedule: NonNullable<ActivityRegistration['schedule']>) {
  return startDay.format(new Date(schedule.startAt)) === startDay.format(new Date(schedule.endAt));
}
function timeRange(schedule: NonNullable<ActivityRegistration['schedule']>) {
  return `${beijing(schedule.startAt, false)} 至 ${beijing(schedule.endAt, !endsOnStartDay(schedule))}`;
}
function activityProgress(row: ActivityRegistration, now: number) {
  if (row.activityStatusCode === 'cancelled' || row.phase === 'cancelled')
    return { key: 'ended', label: '已取消' } as const;
  if (row.activityStatusCode === 'completed') return { key: 'ended', label: '已完成' } as const;
  if (row.phase === 'ended' || (row.schedule && Date.parse(row.schedule.endAt) <= now))
    return { key: 'ended', label: '已结束' } as const;
  if (row.schedule && Date.parse(row.schedule.startAt) <= now)
    return { key: 'ongoing', label: '进行中' } as const;
  return { key: 'upcoming', label: row.schedule ? '待开始' : '时间待确认' } as const;
}
const { data, loading, error, load } = useResource(() => getData().registrations.getMyActivities());
const days = computed(() => [
  ...new Set([...(data.value ?? [])].sort((a, b) => startTime(a) - startTime(b)).map(dayOf)),
]);
const getSessionResults = getData().registrations.getSessionResults;
const expanded = ref<ActivityRegistration>();
const {
  data: sessionDetails,
  loading: resultsLoading,
  error: resultsError,
  load: loadResults,
  cancel: clearResults,
} = useResource(async () => {
  const row = expanded.value;
  if (!row || !getSessionResults) return;
  const detail = await getSessionResults(row.id, row.activityId);
  if (detail.sessionResults?.length) {
    try {
      const activity = await getData().activities.getDetail(row.activityId);
      return { registrationId: row.id, detail, activitySessions: activity.sessions };
    } catch {
      return { registrationId: row.id, detail, activityReadFailed: true };
    }
  }
  return { registrationId: row.id, detail };
});
watch(sessionDetails, (result) => {
  if (!result || !data.value) return;
  data.value = data.value.map((row) =>
    row.id === result.registrationId ? { ...row, serverStatus: result.detail.serverStatus } : row,
  );
});
function toggleResults(row: ActivityRegistration) {
  clearResults();
  expanded.value = expanded.value?.id === row.id ? undefined : row;
  if (expanded.value) void loadResults();
}
const clock = () => Date.parse(getData().controls?.now() ?? new Date().toISOString());
const now = ref(clock());
let tick: ReturnType<typeof setInterval>;
onMounted(() => {
  tick = setInterval(() => {
    now.value = clock();
  }, 15000);
});
onUnmounted(() => clearInterval(tick));
const shown = computed(() => {
  const query = keyword.value.trim().toLocaleLowerCase();
  const rank = { ongoing: 0, upcoming: 1, ended: 2 };
  return (data.value ?? [])
    .map((row) =>
      sessionDetails.value?.registrationId === row.id
        ? { ...row, ...sessionDetails.value.detail }
        : row,
    )
    .map((item) => ({ item, progress: activityProgress(item, now.value) }))
    .sort((a, b) => {
      return (
        rank[a.progress.key] - rank[b.progress.key] ||
        (a.progress.key === 'ended' ? -1 : 1) * (startTime(a.item) - startTime(b.item))
      );
    })
    .filter(
      ({ item, progress }) =>
        (!day.value || dayOf(item) === day.value) &&
        (view.value === 'all' || view.value === progress.key) &&
        (!query ||
          [item.title, item.schedule?.location ?? ''].some((value) =>
            value.toLocaleLowerCase().includes(query),
          )),
    );
});
const next = computed(() =>
  shown.value.find(
    ({ item, progress }) =>
      progress.key !== 'ended' &&
      (item.serverStatus
        ? item.serverStatus !== 'cancelled' && item.serverStatus !== 'reject'
        : item.status !== 'cancelled'),
  ),
);
const today = computed(() => startDay.format(now.value));
const week = computed(() => {
  const current = new Date(now.value + 8 * 60 * 60 * 1000);
  const offset = (current.getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, index) => {
    const date = now.value + (index - offset) * 86400000;
    return {
      key: startDay.format(date),
      weekday: dayOfWeek.format(date),
      number: dayNumber.format(date),
    };
  });
});
const spotlight = computed(() =>
  !loading.value && !error.value && !day.value && !keyword.value && view.value === 'all'
    ? next.value
    : undefined,
);
const agendaHeading = computed(() => {
  if (day.value) return day.value;
  if (keyword.value.trim() || view.value !== 'all') return '筛选结果';
  return shown.value.some(({ progress }) => progress.key !== 'ended') ? '接下来' : '近期记录';
});
const contourWidths = [24, 40, 60, 86, 119, 158, 204, 255, 315, 386];
const emptyText = computed(() =>
  keyword.value.trim() || day.value || view.value !== 'all'
    ? '没有符合条件的活动'
    : '暂无报名关联的活动',
);
onMounted(() => void load());
</script>
<template>
  <div class="page schedule-page">
    <div class="member-topline">
      <h1>日程</h1>
      <small>{{ monthHeading.format(now) }}</small>
    </div>
    <div class="week-strip" role="group" aria-label="本周日期">
      <button
        v-for="date in week"
        :key="date.key"
        type="button"
        :aria-label="date.key"
        :aria-current="date.key === today ? 'date' : undefined"
        :aria-pressed="day === date.key"
        :class="{ 'is-today': !day && date.key === today }"
        @click="day = day === date.key ? '' : date.key"
      >
        <span>{{ date.key === today ? '今天' : date.weekday }}</span>
        <strong>{{ date.number }}</strong>
        <i :class="{ 'has-events': days.includes(date.key) }" aria-hidden="true"></i>
      </button>
    </div>
    <section v-if="spotlight" class="next-duty" aria-label="下一场活动">
      <div class="duty-contours" aria-hidden="true">
        <i
          v-for="width in contourWidths"
          :key="width"
          :style="{ '--contour-width': width + 'px' }"
        ></i>
      </div>
      <div class="duty-topline">
        <span>{{ spotlight.progress.key === 'ongoing' ? '正在进行' : '下一场活动' }}</span>
        <span class="duty-status">{{
          spotlight.item.serverStatus === 'pending'
            ? '待录取'
            : spotlight.item.serverStatus === 'waitlisted'
              ? '候补中'
              : spotlight.item.serverStatus === 'pass'
                ? '报名已通过'
                : '查看报名进度'
        }}</span>
      </div>
      <template v-if="spotlight.item.schedule">
        <div class="duty-time">
          <time :datetime="spotlight.item.schedule.startAt">{{
            beijing(spotlight.item.schedule.startAt, false)
          }}</time>
          <span class="duty-dash" aria-hidden="true"></span>
          <time :datetime="spotlight.item.schedule.endAt">{{
            beijing(spotlight.item.schedule.endAt, false)
          }}</time>
        </div>
        <p
          v-if="dayOf(spotlight.item) !== today || !endsOnStartDay(spotlight.item.schedule)"
          class="duty-date"
        >
          {{ dayOf(spotlight.item)
          }}<template v-if="!endsOnStartDay(spotlight.item.schedule)">
            至 {{ startDay.format(new Date(spotlight.item.schedule.endAt)) }}</template
          >
        </p>
      </template>
      <p id="next-duty-title" class="duty-title">{{ spotlight.item.title }}</p>
      <p v-if="spotlight.item.schedule?.location" class="duty-location">
        <van-icon name="location-o" /> {{ spotlight.item.schedule.location }}
      </p>
      <router-link
        :to="{ name: 'activity', params: { activityId: spotlight.item.activityId } }"
        class="duty-action"
        aria-describedby="next-duty-title"
      >
        <van-icon
          :name="spotlight.item.serverStatus === 'pass' ? 'scan' : 'notes-o'"
          aria-hidden="true"
        />
        {{ spotlight.item.serverStatus === 'pass' ? '查看场次与考勤' : '查看报名与场次' }}
        <van-icon name="arrow" class="duty-arrow" aria-hidden="true" />
      </router-link>
    </section>
    <section v-if="data?.length === 0 && !loading && !error" class="no-duty">
      <h2>暂无报名关联的活动</h2>
      <router-link to="/activities" class="text-button">去找活动</router-link>
    </section>
    <div class="agenda-heading">
      <h2>{{ agendaHeading }}</h2>
      <div class="agenda-controls">
        <router-link to="/my/participation" class="text-button"
          >参与记录 <van-icon name="arrow" aria-hidden="true"
        /></router-link>
        <button
          type="button"
          class="text-button"
          aria-controls="agenda-filters"
          :aria-expanded="filtersOpen"
          @click="filtersOpen = !filtersOpen"
        >
          {{ filtersOpen ? '收起筛选' : '筛选' }}
        </button>
      </div>
    </div>
    <section
      v-show="filtersOpen"
      id="agenda-filters"
      class="activity-filters"
      aria-label="查找我的活动"
    >
      <div class="pill-filter" role="group" aria-label="活动进度">
        <button
          v-for="filter in filters"
          :key="filter.key"
          type="button"
          :aria-pressed="view === filter.key"
          @click="view = filter.key"
        >
          {{ filter.label }}
        </button>
      </div>
      <div v-if="days.length" class="agenda-search">
        <input
          v-model="keyword"
          type="search"
          aria-label="搜索我的活动"
          placeholder="搜索我的活动"
        />
        <select v-model="day" aria-label="按活动开始日期筛选">
          <option value="">全部日期</option>
          <option v-if="day && !days.includes(day)" :value="day">{{ day }}</option>
          <option v-for="date in days" :key="date" :value="date">{{ date }}</option>
        </select>
      </div>
    </section>
    <page-state
      :loading="loading"
      :error="error"
      :empty="Boolean(data?.length) && !shown.length"
      :empty-text="emptyText"
      @retry="load"
      ><template v-for="({ item, progress }, index) in shown" :key="item.id">
        <h2
          v-if="
            !day &&
            !keyword &&
            view === 'all' &&
            progress.key === 'ended' &&
            index > 0 &&
            shown[index - 1]?.progress.key !== 'ended'
          "
          class="agenda-history"
        >
          近期记录
        </h2>
        <article class="my-activity">
          <div v-if="item.schedule" class="agenda-date" aria-hidden="true">
            <strong>{{ dayNumber.format(new Date(item.schedule.startAt)) }}</strong>
            <span>{{ dayOfWeek.format(new Date(item.schedule.startAt)) }}</span>
          </div>
          <div class="agenda-entry">
            <div class="activity-heading">
              <h3>{{ item.title }}</h3>
              <status-badge :tone="progress.key === 'ongoing' ? 'success' : 'neutral'">{{
                progress.label
              }}</status-badge>
            </div>
            <p v-if="item.schedule" class="agenda-time">
              <time :datetime="item.schedule.startAt"
                >{{ dayOf(item) }} {{ timeRange(item.schedule) }}</time
              >
            </p>
            <p v-if="item.schedule?.location" class="agenda-time">{{ item.schedule.location }}</p>
            <registration-result
              :result="item"
              :activity-sessions="
                sessionDetails?.registrationId === item.id
                  ? sessionDetails.activitySessions
                  : undefined
              "
              :show-empty="sessionDetails?.registrationId === item.id && !resultsError"
              :names-unavailable="
                sessionDetails?.registrationId === item.id && sessionDetails.activityReadFailed
              "
              :links="
                item.activityStatusCode !== 'cancelled' && item.activityStatusCode !== 'completed'
              "
              compact
            />
            <p
              v-if="sessionDetails?.registrationId === item.id && sessionDetails.activityReadFailed"
              role="status"
            >
              场次资料读取失败，报名分配结果已保留。
              <button type="button" class="text-button" @click="loadResults">
                重新读取场次资料
              </button>
            </p>
            <page-state
              v-if="expanded?.id === item.id"
              :loading="resultsLoading"
              :error="resultsError"
              @retry="loadResults"
            />
            <div class="activity-actions">
              <button
                v-if="getSessionResults"
                type="button"
                class="text-button"
                :aria-expanded="expanded?.id === item.id"
                @click="toggleResults(item)"
              >
                {{ expanded?.id === item.id ? '收起场次结果' : '展开场次结果' }}
              </button>
              <router-link
                v-if="progress.key !== 'ended'"
                class="text-button activity-destination"
                :to="{ name: 'activity', params: { activityId: item.activityId } }"
              >
                活动详情 ›
              </router-link>
              <router-link v-else to="/my/participation" class="text-button activity-destination"
                >查看参与记录 ›</router-link
              >
              <activity-feedback-panel
                v-if="item.activityStatusCode === 'completed'"
                :activity-id="item.activityId"
              />
            </div>
          </div></article></template
    ></page-state>
    <p class="safety-note">
      临时参加的活动可在<router-link to="/my/participation">参与记录</router-link>中查看。
    </p>
  </div>
</template>

<style scoped>
.schedule-page {
  gap: 0;
}
.week-strip {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 2px;
  padding: 2px 0 10px;
  border-bottom: 1px solid var(--srvf-member-line);
}
.week-strip button {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 1px;
  min-width: 0;
  height: 58px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--srvf-member-ink);
}
.week-strip button span,
.agenda-date span {
  font-size: 11px;
}
.week-strip button strong,
.agenda-date strong {
  font: 650 21px/1.15 var(--srvf-member-digits);
  font-variant-numeric: tabular-nums;
}
.week-strip button i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  margin-top: 2px;
}
.week-strip button i.has-events {
  background: var(--srvf-member-muted);
}
.week-strip button[aria-pressed='true'],
.week-strip .is-today {
  background: var(--srvf-member-ink);
  color: var(--srvf-text-on-inverse);
}
.week-strip :is([aria-pressed='true'], .is-today) i.has-events {
  background: var(--srvf-member-accent);
}
.next-duty {
  display: grid;
  gap: 5px;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  margin-top: 16px;
  padding: 16px;
  border-radius: 12px;
  background: var(--srvf-duty-bg);
  color: var(--srvf-text-on-inverse);
}
.duty-contours {
  position: absolute;
  z-index: -1;
  inset: 0 0 0 34%;
  overflow: hidden;
  pointer-events: none;
  mask-image: linear-gradient(90deg, transparent, black 40%);
  background-image:
    linear-gradient(rgb(144 175 166 / 6%) 1px, transparent 1px),
    linear-gradient(90deg, rgb(144 175 166 / 6%) 1px, transparent 1px);
  background-size: 18px 18px;
}
.duty-contours i {
  position: absolute;
  left: 82%;
  top: 43%;
  width: var(--contour-width);
  height: calc(var(--contour-width) * 0.75);
  border: 1px solid rgb(145 182 179 / 27%);
  transform: translate(-50%, -50%) rotate(-33deg);
  border-radius: 38% 62% 66% 34% / 60% 30% 70% 40%;
}
.duty-contours::after {
  position: absolute;
  left: 82%;
  top: 43%;
  width: 5px;
  height: 5px;
  content: '';
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: var(--srvf-member-accent);
}
.duty-topline,
.duty-action,
.agenda-heading,
.activity-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.duty-topline {
  color: var(--srvf-duty-muted);
  font-size: 13px;
  font-weight: 650;
}
.duty-topline > :first-child::before {
  content: '';
  display: inline-block;
  width: 3px;
  height: 12px;
  margin-inline-end: 8px;
  border-radius: 1px;
  background: var(--srvf-member-accent);
  vertical-align: -1px;
}
.duty-status {
  padding: 2px 7px;
  border: 1px solid var(--srvf-duty-border);
  border-radius: 4px;
  color: var(--srvf-text-on-inverse);
  font-size: 12px;
}
.duty-time {
  display: flex;
  align-items: baseline;
  gap: 9px;
  margin-top: 5px;
  font: 650 clamp(32px, 10.2vw, 40px)/1.08 var(--srvf-member-digits);
  letter-spacing: -0.045em;
  font-variant-numeric: tabular-nums;
}
.duty-time time:last-child {
  font-size: 0.75em;
  color: var(--srvf-duty-muted);
}
.duty-dash {
  align-self: center;
  width: 17px;
  height: 2px;
  background: var(--srvf-duty-border);
}
.duty-date {
  color: var(--srvf-duty-muted);
  font-size: 12px;
}
.duty-title {
  color: inherit;
  font-size: 21px;
  font-weight: 750;
  line-height: 1.28;
  overflow-wrap: anywhere;
}
.duty-location {
  font-size: 13px;
  color: var(--srvf-duty-muted);
  overflow-wrap: anywhere;
}
.duty-action {
  min-height: 46px;
  justify-content: flex-start;
  margin-top: 8px;
  padding: 0 13px;
  border-radius: 7px;
  background: var(--srvf-member-red);
  color: var(--srvf-text-on-inverse);
  font-weight: 750;
}
.duty-action:focus-visible {
  outline: 2px solid white;
  outline-offset: 2px;
}
.duty-arrow {
  margin-inline-start: auto;
}
.agenda-heading {
  margin-top: 15px;
  gap: 6px;
}
.agenda-heading h2 {
  min-width: 0;
}
.agenda-controls {
  display: flex;
  align-items: center;
  gap: 9px;
}
.agenda-controls .text-button {
  font-size: 13px;
  padding-inline: 2px;
}
.agenda-history {
  margin: 18px 0 8px;
  font-size: 18px;
}
.agenda-heading h2,
.no-duty h2 {
  font-size: 18px;
}
.agenda-heading .text-button {
  color: var(--srvf-member-ink);
  flex-shrink: 0;
}
.no-duty {
  padding: 16px;
  background: var(--srvf-bg-subtle);
  border-radius: 7px;
}
.activity-filters {
  display: grid;
  gap: 7px;
  margin-bottom: 10px;
}
.activity-filters .pill-filter {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}
.activity-filters .pill-filter button {
  min-height: 44px;
  padding-inline: 4px;
}
.agenda-search {
  display: grid;
  grid-template-columns: 1fr minmax(0, 0.85fr);
  gap: 7px;
}
.agenda-search input,
.agenda-search select {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  border-radius: 6px;
  font-size: 13px;
}
.my-activity {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 11px;
  padding: 12px 0;
  border-top: 1px solid var(--srvf-member-line);
}
.my-activity:last-child {
  border-bottom: 1px solid var(--srvf-border-default);
}
.agenda-date {
  display: grid;
  align-content: start;
  justify-items: center;
  color: var(--srvf-member-ink);
}
.agenda-entry {
  grid-column: 2;
  display: grid;
  gap: 4px;
  min-width: 0;
}
.activity-heading {
  align-items: flex-start;
}
.activity-heading h3 {
  font-size: 16px;
  overflow-wrap: anywhere;
}
.activity-heading > :last-child {
  flex-shrink: 0;
}
.safety-note {
  margin-top: 12px;
}
.agenda-time {
  font-size: 13px;
  color: var(--srvf-fg-muted);
  overflow-wrap: anywhere;
}
.activity-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 12px;
}
.activity-destination {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
</style>
