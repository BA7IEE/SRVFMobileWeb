<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { Button as VanButton, Icon as VanIcon } from 'vant';
import { getData } from '../../../data';
import { useAuth } from '../../auth/store';
import type { ActivityListItem, AppError } from '../../../data/models';
import { appError } from '../../../shared/errors';
import PageState from '../../../shared/components/PageState.vue';
import StatusBadge from '../../../shared/components/StatusBadge.vue';
import { beijing } from '../../../shared/time';
import {
  ACTIVITY_TYPE_GROUPS,
  activityTypeLabel,
  isActivityTypeCode,
} from '../../../shared/activity-types';
const auth = useAuth();
const key = 'srvf:ui:activities:' + auth.member?.id;
const epoch = auth.epoch;
let saved: {
  keyword?: string;
  type?: string;
  available?: boolean;
  page?: number;
  scroll?: number;
} = {};
try {
  const raw: unknown = __H5__ ? {} : JSON.parse(sessionStorage.getItem(key) ?? '{}');
  if (raw && typeof raw === 'object') saved = raw as typeof saved;
} catch {
  /* 存储不可用或偏好损坏时使用默认值 */
}
const keyword = ref(typeof saved.keyword === 'string' ? saved.keyword : '');
const type = ref(isActivityTypeCode(saved.type) ? saved.type : '');
const h5 = __H5__;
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
const restorePages = Number.isInteger(saved.page) ? Math.min(50, Math.max(1, saved.page!)) : 1;
const restoreScroll =
  typeof saved.scroll === 'number' && Number.isFinite(saved.scroll) ? Math.max(0, saved.scroll) : 0;
function persist(scroll = window.scrollY) {
  if (__H5__ || !auth.ready || auth.epoch !== epoch) return;
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        keyword: keyword.value,
        type: type.value,
        available: available.value,
        page: page.value,
        scroll,
      }),
    );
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
const now = Date.now();
function isEnded(a: ActivityListItem) {
  return a.phase === 'ended' || a.phase === 'cancelled';
}
// 接口按开始时间升序返回；未结束的放前面，已结束的单独成组并按最近结束优先。
const upcoming = computed(() => items.value.filter((a) => !isEnded(a)));
const ended = computed(() =>
  items.value.filter(isEnded).sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt)),
);
function phaseBadge(
  a: ActivityListItem,
): { text: string; tone: 'success' | 'neutral' } | undefined {
  if (a.phase === 'open') return { text: '可报名', tone: 'success' };
  if (a.phase === 'closed') return { text: '报名截止', tone: 'neutral' };
  if (a.phase === 'ended') return { text: '已结束', tone: 'neutral' };
  if (a.phase === 'cancelled') return { text: '已取消', tone: 'neutral' };
  const start = Date.parse(a.startAt);
  const end = Date.parse(a.endAt);
  return start <= now && now < end ? { text: '进行中', tone: 'success' } : undefined;
}
const currentYear = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
}).format(new Date());
function dateParts(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()))
    return { year: '', month: '待定', day: '--', time: '--:--' };
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  const year = `${part('year')}年`;
  return {
    year: year === currentYear ? '' : part('year'),
    month: `${part('month')}月`,
    day: part('day'),
    time: `${part('hour')}:${part('minute')}`,
  };
}
</script>
<template>
  <div class="page activities-page">
    <div class="list-head">
      <h1>活动</h1>
      <span v-if="items.length" class="result-count">共 {{ total }} 项</span>
    </div>
    <section class="filter-bar" aria-label="活动筛选">
      <div class="search-box">
        <van-icon name="search" aria-hidden="true" />
        <label for="activity-search" class="visually-hidden">搜索活动</label
        ><input
          id="activity-search"
          v-model="keyword"
          type="search"
          placeholder="搜索活动名称"
          :disabled="h5 && available"
        />
      </div>
      <div class="filter-row">
        <label for="activity-type" class="visually-hidden">活动类型</label>
        <select id="activity-type" v-model="type" :disabled="h5 && available">
          <option value="">全部类型</option>
          <optgroup v-for="g in ACTIVITY_TYPE_GROUPS" :key="g.code" :label="g.label">
            <option :value="g.code">{{ g.label }}（未细分）</option>
            <option v-for="c in g.children" :key="c.code" :value="c.code">{{ c.label }}</option>
          </optgroup>
        </select>
        <label class="check-label available-filter"
          ><input v-model="available" type="checkbox" />只看可报名</label
        >
      </div>
      <p v-if="h5 && available" class="help">只看可报名时，搜索和类型暂不生效。</p>
    </section>
    <page-state
      :loading="loading && !items.length"
      :error="items.length ? undefined : error"
      :empty="!loading && !items.length"
      empty-text="没有符合条件的活动"
      :empty-hint="
        keyword || type || available ? '换个关键词或类型试试。' : '新活动发布后会出现在这里。'
      "
      @retry="load()"
    >
      <section
        v-for="group in [
          { id: 'upcoming', title: '近期活动', rows: upcoming },
          { id: 'ended', title: '已结束', rows: ended },
        ].filter((g) => g.rows.length)"
        :key="group.id"
        class="activity-group"
        :data-group="group.id"
        :aria-labelledby="'activity-group-' + group.id"
      >
        <h2 :id="'activity-group-' + group.id" class="group-title">
          {{ group.title }}<span class="group-count"> {{ group.rows.length }} 项</span>
        </h2>
        <div class="activity-list">
          <router-link
            v-for="a in group.rows"
            :key="a.id"
            :to="{ name: 'activity', params: { activityId: a.id } }"
            class="activity-card"
            :data-ended="isEnded(a)"
            ><time class="event-date" :datetime="a.startAt">
              <span v-if="dateParts(a.startAt).year" class="event-year">{{
                dateParts(a.startAt).year
              }}</span>
              <span class="event-month">{{ dateParts(a.startAt).month }}</span>
              <strong>{{ dateParts(a.startAt).day }}</strong>
              <span class="event-time">{{ dateParts(a.startAt).time }}</span>
              <span class="visually-hidden">开始：{{ beijing(a.startAt) }}</span>
            </time>
            <div class="event-body">
              <div
                v-if="activityTypeLabel(a.type) || a.invitation || phaseBadge(a)"
                class="event-topline"
              >
                <span class="event-type"
                  >{{ activityTypeLabel(a.type)
                  }}<template v-if="a.invitation"
                    >{{ activityTypeLabel(a.type) ? ' · ' : '' }}受邀可见</template
                  ></span
                ><status-badge v-if="phaseBadge(a)" :tone="phaseBadge(a)!.tone">{{
                  phaseBadge(a)!.text
                }}</status-badge>
              </div>
              <h3>{{ a.title }}</h3>
              <p v-if="a.summary" class="event-summary">{{ a.summary }}</p>
              <p class="event-place">
                <van-icon name="location-o" aria-hidden="true" /><span>{{ a.location }}</span>
              </p>
            </div></router-link
          >
        </div>
      </section>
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
        <p v-else class="safety-note">已显示全部 {{ total }} 项</p>
      </div>
    </page-state>
  </div>
</template>
