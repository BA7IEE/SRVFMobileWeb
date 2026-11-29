<script setup lang="ts">
import { ref, watch, onUnmounted } from 'vue';
import { Popup as VanPopup, Button as VanButton } from 'vant';
import { renderCredential } from '../../platform/scanner';
import { onSessionCleanup, onBackgroundCleanup } from '../storage';
const props = defineProps<{
  show: boolean;
  payload?: string;
  title: string;
  description: string;
  official?: boolean;
}>();
const emit = defineEmits<{ 'update:show': [boolean] }>();
const unofficialNotice = __MOCK__ ? '仅用于演示，不可用于真实考勤' : '此码只交给本场负责人核验。';
const unofficialAlt = __MOCK__ ? '（演示）' : '';
const url = ref<string>();
const error = ref('');
let epoch = 0;
let owned = false;
function release() {
  epoch++;
  if (owned && url.value) URL.revokeObjectURL(url.value);
  owned = false;
  url.value = undefined;
}
watch(
  () => [props.show, props.payload],
  async () => {
    release();
    if (!props.show || !props.payload) return;
    const id = epoch;
    error.value = '';
    if (props.payload.startsWith('blob:')) {
      owned = true;
      url.value = props.payload;
      return;
    }
    try {
      const next = await renderCredential(props.payload);
      if (id !== epoch) URL.revokeObjectURL(next);
      else {
        owned = true;
        url.value = next;
      }
    } catch {
      if (id === epoch) error.value = '二维码暂时无法显示，请关闭后重试，或联系现场负责人。';
    }
  },
  { immediate: true },
);
const unregister = onSessionCleanup(() => {
  release();
  emit('update:show', false);
});
const unregisterBackground = onBackgroundCleanup(() => {
  release();
  emit('update:show', false);
});
onUnmounted(() => {
  release();
  unregister();
  unregisterBackground();
});
</script>
<template>
  <van-popup
    :show="show"
    position="bottom"
    teleport="body"
    :close-on-click-overlay="false"
    @update:show="emit('update:show', $event)"
    ><section class="full-popup" role="dialog" aria-modal="true" :aria-label="title">
      <h1>{{ title }}</h1>
      <p class="notice">
        {{ official ? '此码由考勤服务签发，只交给本场负责人核验。' : unofficialNotice }}
      </p>
      <img v-if="url" :src="url" :alt="official ? title : title + unofficialAlt" class="qr-image" />
      <p v-if="error" role="alert" class="error">{{ error }}</p>
      <p v-else-if="!url" role="status">正在生成二维码…</p>
      <p>{{ description }}</p>
      <van-button type="primary" autofocus @click="emit('update:show', false)"
        >关闭二维码</van-button
      >
    </section></van-popup
  >
</template>
