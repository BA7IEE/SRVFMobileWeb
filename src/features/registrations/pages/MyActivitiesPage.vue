<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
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
  const sessionResults = await getSessionResults(row.id, row.activityId);
  const activity = sessionResults?.length
    ? await getData()
        .activities.getDetail(row.activityId)
        .catch(() => undefined)
    : undefined;
  return { registrationId: row.id, sessionResults, activitySessions: activity?.sessions };
});
function toggleResults(row: ActivityRegistration) {
  clearResults();
  expanded.value = expanded.value?.id === row.id ? undefined : row;
  if (expanded.value) void loadResults();
}
const shown = computed(() => {
  const query = keyword.value.trim().toLocaleLowerCase();
  const now = Date.parse(getData().controls?.now() ?? new Date().toISOString());
  return (data.value ?? [])
    .map((item) => ({ item, progress: activityProgress(item, now) }))
    .filter(
      ({ item, progress }) =>
        (view.value === 'all' || view.value === progress.key) &&
        (!query ||
          [item.title, item.schedule?.location ?? ''].some((value) =>
            value.toLocaleLowerCase().includes(query),
          )),
    );
});
const emptyText = computed(() =>
  keyword.value.trim() || view.value !== 'all' ? '没有符合条件的活动' : '暂无报名关联的活动',
);
onMounted(() => void load());
</script>
<template>
  <div class="page">
    <div class="page-intro">
      <h1>我的活动</h1>
    </div>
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
      :empty="!shown.length"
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
        <registration-result
          :result="
            sessionDetails?.registrationId === item.id
              ? { ...item, sessionResults: sessionDetails.sessionResults }
              : item
          "
          :activity-sessions="
            sessionDetails?.registrationId === item.id ? sessionDetails.activitySessions : undefined
          "
          :show-empty="sessionDetails?.registrationId === item.id && !resultsError"
          :links="progress.key !== 'ended'"
          compact
        />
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
