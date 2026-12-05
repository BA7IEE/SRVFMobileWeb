<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Button as VanButton } from 'vant';
import { getData } from '../../../data';
import type { NoticeDetail, NoticeSummary } from '../../../data/models';
import { appError, fail } from '../../../shared/errors';
import { beijing } from '../../../shared/time';
import PageState from '../../../shared/components/PageState.vue';
import { useAuth } from '../../auth/store';
import { noticeReadReceipts } from '../read-receipts';
const route = useRoute();
const auth = useAuth();
const noticeId = computed(() =>
  typeof route.params.noticeId === 'string' ? route.params.noticeId : undefined,
);
const receipts = computed(() => (auth.session ? noticeReadReceipts(auth) : undefined));
const items = ref<NoticeSummary[]>([]);
const loading = ref(false);
const error = ref<ReturnType<typeof appError>>();
const hasMore = ref(false);
const page = ref(1);
const loaded = ref(false);
const detail = ref<NoticeDetail>();
const detailError = ref('');
const detailLoading = ref(false);
let detailRequest = 0;
function isRead(notice: NoticeSummary) {
  return notice.read || receipts.value?.get(notice.id) === 'confirmed';
}
async function load(more = false) {
  const home = getData().memberHome;
  if (!home) {
    error.value = fail('not-configured', '当前客户端未接通通知服务');
    return;
  }
  loading.value = true;
  if (!more) error.value = undefined;
  try {
    const next = await home.listNotices(more ? page.value + 1 : 1);
    items.value = more ? [...items.value, ...next.items] : next.items;
    page.value = next.page;
    hasMore.value = next.hasMore;
    loaded.value = true;
  } catch (e) {
    if (!more) error.value = appError(e);
  } finally {
    loading.value = false;
  }
}
async function open(id: string) {
  const request = ++detailRequest;
  const home = getData().memberHome;
  detail.value = undefined;
  detailError.value = '';
  detailLoading.value = Boolean(home);
  if (!home) {
    detailError.value = '当前客户端未接通通知服务';
    return;
  }
  try {
    const notice = await home.getNotice(id);
    if (request === detailRequest) detail.value = notice;
  } catch (e) {
    if (request === detailRequest) detailError.value = appError(e).message;
  } finally {
    if (request === detailRequest) detailLoading.value = false;
  }
}
async function mark() {
  const home = getData().memberHome;
  const current = detail.value;
  const sessionReceipts = receipts.value;
  if (!home || !current || !sessionReceipts || sessionReceipts.has(current.id) || current.read)
    return;
  sessionReceipts.set(current.id, 'pending');
  detailError.value = '';
  try {
    await home.markNoticeRead(current.id);
    sessionReceipts.set(current.id, 'confirmed');
  } catch (e) {
    sessionReceipts.delete(current.id);
    if (detail.value?.id === current.id) {
      const app = appError(e);
      detailError.value =
        app.kind === 'result-unknown'
          ? app.message + '请重新打开通知核对，不要自动重发。'
          : app.message;
    }
  }
}
watch(
  noticeId,
  (id) => {
    if (id) {
      void open(id);
      return;
    }
    detailRequest++;
    detail.value = undefined;
    detailError.value = '';
    detailLoading.value = false;
    if (!loaded.value && !loading.value) void load();
  },
  { immediate: true },
);
</script>
<template>
  <div class="page">
    <div class="page-intro">
      <h1>通知</h1>
      <p class="muted">打开通知不会自动标成已读。微信订阅需要官方模板编号，这里不能代为订阅。</p>
    </div>
    <router-link v-if="noticeId" to="/my/notices">返回通知列表</router-link>
    <page-state
      v-else
      :loading="loading && !items.length"
      :error="items.length ? undefined : error"
      :empty="loaded && !items.length"
      empty-text="暂无通知"
      @retry="load()"
    >
      <section class="panel notice-list">
        <button v-for="item in items" :key="item.id" class="notice-row" @click="open(item.id)">
          <span class="notice-title">{{ item.pinned ? '置顶 · ' : '' }}{{ item.title }}</span>
          <span class="notice-meta">{{ isRead(item) ? '已读' : '未读' }}</span>
        </button>
      </section>
    </page-state>
    <van-button v-if="!noticeId && hasMore" plain :loading="loading" @click="load(true)">
      加载更多
    </van-button>
    <p v-if="detailLoading" role="status">正在加载通知</p>
    <section v-if="detail" class="panel">
      <h2>{{ detail.title }}</h2>
      <p class="muted">
        {{ detail.kind }}<span v-if="detail.publishedAt"> · {{ beijing(detail.publishedAt) }}</span>
      </p>
      <p class="long-text">{{ detail.body }}</p>
      <van-button
        v-if="!isRead(detail)"
        type="primary"
        :loading="receipts?.get(detail.id) === 'pending'"
        @click="mark"
        >标为已读</van-button
      >
      <p v-else class="success" role="status">已读</p>
    </section>
    <p v-if="detailError" class="error" role="alert">{{ detailError }}</p>
  </div>
</template>
