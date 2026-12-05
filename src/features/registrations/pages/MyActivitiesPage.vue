<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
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
const dateTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'medium',
  timeStyle: 'short',
});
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
const emptyText = computed(() =>
  keyword.value.trim() || day.value || view.value !== 'all'
    ? '没有符合条件的活动'
    : '暂无报名关联的活动',
);
onMounted(() => void load());
</script>
<template>
  <div class="page">
    <div class="page-intro">
      <div>
        <span class="section-label">{{ startDay.format(now) }} · 北京时间</span>
        <h1>日程</h1>
      </div>
      <router-link v-if="getData().memberHome" to="/my/notices" class="text-button"
        >通知</router-link
      >
    </div>
    <section v-if="data?.length === 0 && !loading && !error" class="panel next-duty">
      <h2>暂无报名关联的活动</h2>
      <router-link to="/activities" class="text-button">去找活动 ›</router-link>
    </section>
    <section
      v-if="!loading && !error && next && !day && !keyword && view === 'all'"
      class="panel next-duty"
    >
      <span class="section-label">{{
        next.progress.key === 'ongoing' ? '正在进行' : '最近日程'
      }}</span>
      <h2>现在能办的事</h2>
      <strong>{{ next.item.title }}</strong>
      <p>
        {{
          next.item.schedule
            ? dateTime.format(new Date(next.item.schedule.startAt))
            : '活动时间待确认'
        }}
        ·
        {{
          next.item.serverStatus === 'pending'
            ? '待录取'
            : next.item.serverStatus === 'waitlisted'
              ? '候补中'
              : next.item.serverStatus === 'pass'
                ? '报名已通过'
                : '查看报名进度'
        }}
      </p>
      <router-link
        :to="{ name: 'activity', params: { activityId: next.item.activityId } }"
        class="text-button"
        >查看报名与场次 ›</router-link
      >
    </section>
    <section class="activity-filters" aria-label="查找我的活动">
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
      <select v-if="days.length" v-model="day" aria-label="按活动开始日期筛选">
        <option value="">全部开始日期</option>
        <option v-for="date in days" :key="date" :value="date">{{ date }}</option>
      </select>
      <input
        v-model="keyword"
        type="search"
        aria-label="搜索我的活动"
        placeholder="搜索活动名称或地点"
      />
    </section>
    <page-state
      :loading="loading"
      :error="error"
      :empty="Boolean(data?.length) && !shown.length"
      :empty-text="emptyText"
      @retry="load"
      ><article v-for="{ item, progress } in shown" :key="item.id" class="panel my-activity">
        <div class="activity-heading">
          <h2>{{ item.title }}</h2>
          <status-badge :tone="progress.key === 'ongoing' ? 'success' : 'neutral'">{{
            progress.label
          }}</status-badge>
        </div>
        <dl v-if="item.schedule" class="schedule-facts">
          <div>
            <dt>时间</dt>
            <dd>
              <time :datetime="item.schedule.startAt">{{
                dateTime.format(new Date(item.schedule.startAt))
              }}</time>
              至
              <time :datetime="item.schedule.endAt">{{
                dateTime.format(new Date(item.schedule.endAt))
              }}</time>
            </dd>
          </div>
          <div v-if="item.schedule.location">
            <dt>地点</dt>
            <dd>{{ item.schedule.location }}</dd>
          </div>
        </dl>
        <p v-if="progress.key === 'ongoing' && item.serverStatus === 'pass'" class="help">
          展开场次结果，查看已录取场次的考勤入口。
        </p>
        <registration-result
          :result="item"
          :activity-sessions="
            sessionDetails?.registrationId === item.id ? sessionDetails.activitySessions : undefined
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
          <button type="button" class="text-button" @click="loadResults">重新读取场次资料</button>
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
        </div></article
    ></page-state>
    <p class="safety-note">
      临时参加的活动可在<router-link to="/my/participation">参与记录</router-link>中查看。
    </p>
  </div>
</template>

<style scoped>
.page-intro {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.next-duty {
  border-inline-start: 4px solid var(--srvf-fg-default);
}
.activity-filters {
  display: grid;
  gap: var(--srvf-space-xs);
  margin-bottom: var(--srvf-space-sm);
}

.activity-filters .pill-filter {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--srvf-space-xxs);
}

.activity-filters select,
.activity-filters input {
  width: 100%;
  min-height: 44px;
  padding: 0 var(--srvf-space-sm);
  border: 1px solid var(--srvf-border-default);
  border-radius: var(--srvf-radius-control);
  background: var(--srvf-bg-surface);
  color: var(--srvf-fg-default);
  font: inherit;
}

.my-activity {
  display: grid;
  gap: var(--srvf-space-xs);
}

.activity-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--srvf-space-xs);
}

.activity-heading h2 {
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}

.activity-heading > :last-child {
  flex-shrink: 0;
}

.schedule-facts {
  display: grid;
  gap: var(--srvf-space-xxs);
  margin: 0;
  font-size: var(--srvf-text-sm);
}

.schedule-facts div {
  display: grid;
  grid-template-columns: 2.5em minmax(0, 1fr);
}

.schedule-facts dt {
  color: var(--srvf-fg-muted);
}

.schedule-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.my-activity :deep(.registration-result),
.activity-actions {
  padding-top: var(--srvf-space-xs);
  border-top: 1px solid var(--srvf-border-default);
}

.activity-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--srvf-space-sm);
}
.activity-destination {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
</style>
