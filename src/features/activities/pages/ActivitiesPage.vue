<script lang="ts">
type ListView = {
  keyword?: string;
  type?: string;
  available?: boolean;
  page?: number;
  scroll?: number;
};

// H5 keeps only the view state in memory, scoped to the authenticated session.
const sessionViews = new WeakMap<object, ListView>();
</script>

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { Button as VanButton, Icon as VanIcon } from 'vant';
import { getData } from '../../../data';
import { useAuth } from '../../auth/store';
import type { ActivityListItem, AppError } from '../../../data/models';
import { appError } from '../../../shared/errors';
import PageState from '../../../shared/components/PageState.vue';
import StatusBadge from '../../../shared/components/StatusBadge.vue';
import { activityTypeLabel, activityTypes } from '../activity-types';
import { beijing } from '../../../shared/time';
const auth = useAuth();
const key = 'srvf:ui:activities:' + auth.member?.id;
const epoch = auth.epoch;
const h5 = __H5__;
const session = auth.session;
const typeOptions = h5
  ? activityTypes
  : new Map(['培训', '演练', '服务'].map((type) => [type, type]));
let saved: ListView = {};
if (h5) {
  if (session) saved = sessionViews.get(session) ?? {};
} else {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(key) ?? '{}');
    if (raw && typeof raw === 'object') saved = raw as ListView;
  } catch {
    /* 存储不可用或偏好损坏时使用默认值 */
  }
}
const keyword = ref(typeof saved.keyword === 'string' ? saved.keyword : '');
const type = ref(saved.type && typeOptions.has(saved.type) ? saved.type : '');
const available = ref(saved.available === true);
const items = ref<ActivityListItem[]>([]);
const error = ref<AppError>();
const loading = ref(false);
const page = ref(1);
const hasMore = ref(false);
const total = ref(0);
let sequence = 0;
let controller: AbortController | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
const restorePages = Number.isInteger(saved.page) ? Math.max(1, saved.page!) : 1;
const restoreScroll =
  typeof saved.scroll === 'number' && Number.isFinite(saved.scroll) ? Math.max(0, saved.scroll) : 0;
function persist(scroll = window.scrollY) {
  if (!auth.ready || auth.epoch !== epoch) return;
  const view = {
    keyword: keyword.value,
    type: type.value,
    available: available.value,
    page: page.value,
    scroll,
  };
  if (h5) {
    if (auth.session) sessionViews.set(auth.session, view);
    return;
  }
  try {
    sessionStorage.setItem(key, JSON.stringify(view));
  } catch {
    /* 偏好写入失败不阻断浏览 */
  }
}
async function load(more = false, pages = 1, scroll?: number) {
  const id = ++sequence;
  controller?.abort();
  const request = new AbortController();
  controller = request;
  loading.value = true;
  error.value = undefined;
  if (!more) {
    page.value = 1;
    items.value = [];
  }
  try {
    let nextPage = more ? page.value + 1 : 1;
    do {
      const next = await getData().activities.list(
        { keyword: keyword.value, type: type.value, available: available.value, page: nextPage },
        request.signal,
      );
      if (id !== sequence) return;
      items.value = [...new Map([...items.value, ...next.items].map((x) => [x.id, x])).values()];
      page.value = next.page;
      total.value = next.total;
      hasMore.value = next.hasMore;
      nextPage++;
    } while (!more && hasMore.value && nextPage <= pages);
    if (scroll !== undefined) {
      await nextTick();
      if (id === sequence) window.scrollTo({ top: scroll, behavior: 'instant' });
    }
  } catch (e) {
    if (id === sequence && appError(e).kind !== 'cancelled') error.value = appError(e);
  } finally {
    if (id === sequence) loading.value = false;
  }
}
watch(
  [keyword, type, available],
  () => {
    clearTimeout(timer);
    sequence++;
    controller?.abort();
    items.value = [];
    page.value = 1;
    loading.value = true;
    error.value = undefined;
    persist(0);
    timer = setTimeout(() => void load(), 250);
  },
  { flush: 'sync' },
);
const resume = () => void load(false, page.value);
onMounted(() => {
  void load(false, restorePages, restoreScroll);
  window.addEventListener('srvf:resume', resume);
});
onBeforeRouteLeave(() => persist());
onUnmounted(() => {
  controller?.abort();
  clearTimeout(timer);
  sequence++;
  window.removeEventListener('srvf:resume', resume);
});
const phases = {
  published: '已发布',
  open: '开放报名',
  closed: '报名截止',
  ended: '已结束',
  cancelled: '已取消',
};
const calendarLabel = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  weekday: 'short',
  day: 'numeric',
});
function dateParts(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return { weekday: '', day: '待定' };
  const parts = calendarLabel.formatToParts(date);
  return {
    weekday: parts.find((part) => part.type === 'weekday')?.value,
    day: parts.find((part) => part.type === 'day')?.value,
  };
}
</script>
<template>
  <div class="page activities-page">
    <div class="member-topline"><h1>找活动</h1></div>
    <section class="filter-panel" aria-label="活动筛选">
      <div v-if="!h5 || !available" class="discovery-search">
        <van-icon name="search" aria-hidden="true" />
        <input v-model="keyword" aria-label="搜索活动" type="search" placeholder="搜索活动" />
        <button
          v-if="keyword"
          class="clear-query"
          type="button"
          aria-label="清除搜索"
          @click="keyword = ''"
        >
          <van-icon name="cross" aria-hidden="true" />
        </button>
      </div>
      <div class="discovery-filters">
        <select
          v-if="!h5 || !available"
          v-model="type"
          :class="{ selected: type }"
          aria-label="活动类型"
        >
          <option value="">全部类型</option>
          <option v-for="[code, label] in typeOptions" :key="code" :value="code">
            {{ label }}
          </option>
        </select>
        <label class="check-label available-filter" :class="{ selected: available }">
          <input v-model="available" type="checkbox" />{{
            h5 ? '只看公开报名活动' : '只看可报名活动'
          }}
        </label>
      </div>
    </section>
    <page-state
      :loading="loading && !items.length"
      :error="items.length ? undefined : error"
      :empty="!loading && !items.length"
      empty-text="没有符合条件的活动"
      @retry="load()"
    >
      <section class="activity-board" aria-labelledby="activity-board-title">
        <div class="board-heading">
          <h2 id="activity-board-title">{{ h5 && available ? '公开报名活动' : '活动列表' }}</h2>
          <span class="result-count">共 {{ total }} 项</span>
        </div>
        <div class="activity-list">
          <router-link
            v-for="a in items"
            :key="a.id"
            :to="{ name: 'activity', params: { activityId: a.id } }"
            class="activity-card"
            ><div class="event-date" aria-hidden="true">
              <strong>{{ dateParts(a.startAt).day }}</strong>
              <span class="event-month">{{ dateParts(a.startAt).weekday }}</span>
            </div>
            <div class="event-body">
              <div class="event-topline">
                <span class="event-type"
                  >{{ activityTypeLabel(a.type)
                  }}<template v-if="a.invitation"> · 受邀可见</template></span
                ><status-badge :tone="a.phase === 'open' ? 'success' : 'neutral'">{{
                  phases[a.phase]
                }}</status-badge>
              </div>
              <h2>{{ a.title }}</h2>
              <div class="event-facts">
                <p>
                  <time :datetime="a.startAt">{{ beijing(a.startAt) }}</time>
                  <span v-if="a.location"> · {{ a.location }}</span>
                </p>
              </div>
            </div>
            <van-icon name="arrow" class="activity-arrow" aria-hidden="true" />
          </router-link>
        </div>
        <div class="board-footer">
          <div v-if="error && items.length" class="error-box" role="alert">
            <p>{{ error.message }}，已读取的活动仍保留。</p>
            <van-button plain :loading="loading" @click="load(true)">重试加载更多</van-button>
          </div>
          <van-button
            v-else-if="hasMore"
            plain
            :loading="loading"
            :disabled="loading"
            @click="load(true)"
            >加载更多</van-button
          >
          <p v-else class="safety-note">已显示当前筛选的全部结果</p>
        </div>
      </section>
    </page-state>
  </div>
</template>

<style scoped>
.activities-page {
  gap: 0;
}
.filter-panel {
  gap: 8px;
  padding: 0;
  border-bottom: 0;
}
.discovery-search {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border: 1px solid var(--srvf-member-line);
  border-radius: 7px;
  color: var(--srvf-fg-muted);
  background: var(--srvf-member-field);
}
.discovery-search:focus-within {
  box-shadow: var(--srvf-focus-ring);
}
.discovery-search input {
  min-height: 44px;
  padding: 0;
  width: 100%;
  background: transparent;
  border: 0;
  box-shadow: none;
}
.clear-query {
  display: grid;
  place-items: center;
  width: 44px;
  min-height: 44px;
  margin-inline-end: -8px;
  border: 0;
  background: transparent;
  color: var(--srvf-member-muted);
}
.discovery-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.discovery-filters select,
.available-filter {
  width: auto;
  max-width: 100%;
  min-height: 44px;
  border: 1px solid var(--srvf-member-line);
  border-radius: 6px;
  color: var(--srvf-member-ink);
  background-color: var(--srvf-bg-surface);
  font-size: 14px;
}
.discovery-filters select {
  width: auto;
  min-width: 0;
  max-width: min(100%, 10em);
}
.available-filter {
  padding: 0 10px;
}
.available-filter input {
  width: 15px;
  height: 15px;
  min-height: 15px;
}
.discovery-filters .selected {
  background-color: var(--srvf-member-ink);
  --srvf-fg-muted: var(--srvf-text-on-inverse);
  color: var(--srvf-text-on-inverse);
}
.activity-board {
  gap: 4px;
}
.board-heading {
  align-items: baseline;
  margin: 16px 0 0;
  padding: 2px 0 4px;
}
.board-heading h2 {
  font-size: 18px;
}
.activity-list {
  gap: 0;
}
.activity-card {
  grid-template-columns: 44px minmax(0, 1fr) 12px;
  gap: 12px;
  padding: 13px 0;
  border: 0;
  border-top: 1px solid var(--srvf-member-line);
  border-radius: 0;
  box-shadow: none;
  align-items: start;
}
.activity-card:last-child {
  border-bottom: 1px solid var(--srvf-member-line);
}
.event-date {
  padding: 5px 0;
  align-content: center;
  border: 0;
  border-radius: 5px;
  background: var(--srvf-member-field);
}
.event-date strong {
  font: 650 23px/1.05 var(--srvf-member-digits);
}
.event-topline :deep(.status-badge) {
  min-height: 0;
  padding: 2px 6px;
  border: 0;
  border-radius: 4px;
  background: var(--srvf-member-badge);
  color: var(--srvf-member-muted);
}
.event-topline :deep(.status-badge[data-tone='success']) {
  color: var(--srvf-member-green);
  background: var(--srvf-member-mint);
}
.event-topline :deep(.status-badge .status-dot) {
  display: none;
}
.event-body {
  gap: 3px;
}
.event-topline {
  justify-content: start;
  flex-wrap: wrap;
  gap: 6px;
}
.activity-card h2 {
  font-size: 16px;
  overflow-wrap: anywhere;
}
.event-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 8px;
  padding: 0;
  border: 0;
}
.event-facts time,
.event-facts p {
  display: inline;
  color: var(--srvf-fg-muted);
  font-size: 13px;
}
.activity-arrow {
  align-self: center;
  color: var(--srvf-fg-muted);
}
.board-footer {
  margin-top: 7px;
}
</style>
