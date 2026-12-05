<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Icon as VanIcon, Tabbar as VanTabbar, TabbarItem as VanTabbarItem } from 'vant';
import { getData } from './data';
import { useAuth } from './features/auth/store';
import { router } from './app/router';
import { cleanupDevices } from './shared/storage';
import { hasInAppHistory, parentTarget, safeTarget } from './app/router/safe-target';
const auth = useAuth();
const route = useRoute();
const chunkError = ref(false);
const recoveringEpoch = ref<number>();
const recovering = computed(() => recoveringEpoch.value === auth.epoch);
const MockPanel = __MOCK__
  ? defineAsyncComponent(() => import('./devtools/ScenarioPanel.vue'))
  : undefined;
const mock = __MOCK__;
const hasNotices = Boolean(getData().memberHome);
const tabs = computed(() => Boolean(route.meta.tab) && auth.ready);
const showBack = computed(() => {
  if (route.meta.tab || route.name === 'login' || route.name === 'password-recovery') return false;
  if (route.name === 'system') return hasInAppHistory(router.options.history.state.back);
  return true;
});
const viewKey = computed(() => {
  // These pages own the auth transition. Keep them mounted until their redirect completes.
  if (route.name === 'login' || route.name === 'wecom-return') return route.name;
  return `${auth.epoch}:${auth.revision}:${route.fullPath}`;
});
watch(
  () => auth.state,
  (state) => {
    if (route.meta.public) return;
    const query = { returnTo: safeTarget(route.path) };
    if (state === 'expired' || state === 'anonymous')
      void router.replace({ path: '/login', query });
    else if (state === 'blocked') void router.replace('/system/blocked');
    else if (state === 'unavailable') void router.replace({ path: '/system/unavailable', query });
  },
);
async function recover() {
  if (!auth.session || recovering.value) return;
  const epoch = auth.epoch;
  recoveringEpoch.value = epoch;
  try {
    await auth.revalidate();
    if (epoch === auth.epoch && auth.ready) window.dispatchEvent(new Event('srvf:resume'));
  } finally {
    if (recoveringEpoch.value === epoch) recoveringEpoch.value = undefined;
  }
}
function back() {
  const previous = router.options.history.state.back;
  if (typeof previous === 'string' && previous.startsWith('/') && !previous.startsWith('/login'))
    router.back();
  else void router.replace(parentTarget(route.path));
}
function resume() {
  if (document.visibilityState === 'visible') void recover();
  else cleanupDevices();
}
function pageShow(event: PageTransitionEvent) {
  if (event.persisted) void recover();
}
function failed(event: Event) {
  event.preventDefault();
  chunkError.value = true;
}
onMounted(() => {
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('pageshow', pageShow);
  window.addEventListener('vite:preloadError', failed);
});
onUnmounted(() => {
  document.removeEventListener('visibilitychange', resume);
  window.removeEventListener('pageshow', pageShow);
  window.removeEventListener('vite:preloadError', failed);
});
</script>
<template>
  <div class="app-shell" :class="{ 'has-tabs': tabs }">
    <div class="app-top">
      <div v-if="mock" class="mock-banner" role="status">
        <span><van-icon name="info-o" /> 演示模式 · 数据不是真实记录</span>
        <component :is="MockPanel" v-if="MockPanel" />
      </div>
      <header class="app-header">
        <button v-if="showBack" class="icon-button" aria-label="返回" @click="back">
          <van-icon name="arrow-left" />
        </button>
        <span v-else class="brand-lockup" aria-label="SRVF 队员端">
          <span class="brand-sigil" aria-hidden="true"></span>
          <span class="brand-wordmark">SRVF<span>队员端</span></span>
        </span>
        <strong v-if="!route.meta.tab && route.name !== 'login'" class="app-page-title">{{
          route.meta.title
        }}</strong>
        <router-link
          v-if="tabs && hasNotices"
          to="/my/notices"
          class="icon-button notices-link"
          aria-label="通知"
        >
          <van-icon name="bell" />
        </router-link>
        <span v-else class="header-right">{{ route.meta.tab ? '深圳公益救援队' : 'SRVF' }}</span>
      </header>
    </div>
    <p v-if="recovering" class="page-status" role="status">正在重新确认身份与页面状态…</p>
    <main v-show="!recovering" id="main" :aria-busy="auth.state === 'initializing'">
      <div v-if="chunkError" class="panel page-status-panel">
        <h1>页面资源已更新</h1>
        <p>请先核对未确认的操作与未保存内容，再刷新页面。不会自动重复提交。</p>
        <button class="text-button" @click="router.go(0)">重新加载</button>
      </div>
      <div v-else-if="auth.state === 'initializing'" class="page-status">正在确认身份…</div>
      <router-view v-else-if="route.meta.public || auth.ready" :key="viewKey" />
    </main>
    <van-tabbar v-if="tabs" route safe-area-inset-bottom class="bottom-tabs">
      <van-tabbar-item replace to="/my/activities" icon="calendar-o" aria-label="日程"
        >日程</van-tabbar-item
      >
      <van-tabbar-item replace to="/activities" icon="search" aria-label="找活动"
        >找活动</van-tabbar-item
      >
      <van-tabbar-item replace to="/my" icon="user-o" aria-label="我的">我的</van-tabbar-item>
    </van-tabbar>
  </div>
</template>
