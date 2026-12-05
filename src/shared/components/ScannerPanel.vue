<script setup lang="ts">
import { nextTick, onUnmounted, ref, watch } from 'vue';
import { Button as VanButton } from 'vant';
import { CameraAdapter } from '../../platform/camera';
import { decodeFile, decodePixels } from '../../platform/scanner';
import { appError } from '../errors';
import { onSessionCleanup } from '../storage';
const props = defineProps<{
  demoCode?: () => string;
  disabled?: boolean;
  label: string;
  simulation?: 'default' | 'denied' | 'unavailable' | 'timeout' | 'ignored';
}>();
const emit = defineEmits<{ recognized: [string] }>();
const mock = __MOCK__;
const camera = new CameraAdapter();
const state = ref('idle');
const error = ref('');
const video = ref<HTMLVideoElement>();
let frame = 0;
let epoch = 0;
function stop() {
  epoch++;
  camera.stop();
  cancelAnimationFrame(frame);
  if (video.value) video.value.srcObject = null;
  state.value = 'idle';
}
function recognized(code: string) {
  stop();
  state.value = 'recognized';
  emit('recognized', code);
}
async function start() {
  if (props.disabled || state.value === 'requesting' || state.value === 'scanning') return;
  error.value = '';
  state.value = 'requesting';
  if (mock && props.simulation === 'ignored') return;
  if (mock && (props.simulation === 'denied' || props.simulation === 'unavailable')) {
    state.value = props.simulation;
    error.value =
      props.simulation === 'denied'
        ? '模拟相机权限被拒绝，请开启权限或联系现场负责人'
        : '模拟相机不可用，请联系现场负责人';
    return;
  }
  const id = epoch;
  try {
    const stream = await camera.start();
    if (id !== epoch) return;
    await nextTick();
    if (!video.value) {
      camera.stop();
      return;
    }
    video.value.srcObject = stream;
    await video.value.play();
    if (id !== epoch) return;
    state.value = 'scanning';
    scan(id);
  } catch (e) {
    if (id === epoch) {
      stop();
      state.value = 'unavailable';
      error.value =
        appError(e).kind === 'business-rejected'
          ? '无法使用相机，请检查相机权限或关闭占用相机的应用。'
          : '相机暂时不可用，请重试。';
    }
  }
}
function scan(id: number) {
  if (id !== epoch || !video.value) return;
  const v = video.value;
  if (v.readyState >= 2) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(v.videoWidth, 640);
    canvas.height = Math.round((v.videoHeight * canvas.width) / v.videoWidth);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      void decodePixels(ctx.getImageData(0, 0, canvas.width, canvas.height))
        .then((code) => {
          if (id === epoch) recognized(code);
        })
        .catch(() => {
          if (id === epoch) frame = requestAnimationFrame(() => scan(id));
        });
      return;
    }
  }
  frame = requestAnimationFrame(() => scan(id));
}
async function file(event: Event) {
  const input = event.target as HTMLInputElement;
  const selected = input.files?.[0];
  input.value = '';
  if (!selected || props.disabled) return;
  stop();
  error.value = '';
  const id = epoch;
  try {
    const code = await decodeFile(selected);
    if (id === epoch) recognized(code);
  } catch (e) {
    if (id === epoch) error.value = appError(e).message;
  }
}
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) stop();
  },
);
function visibility() {
  if (document.hidden) stop();
}
document.addEventListener('visibilitychange', visibility);
const unregister = onSessionCleanup(stop);
onUnmounted(() => {
  stop();
  document.removeEventListener('visibilitychange', visibility);
  unregister();
});
</script>
<template>
  <section class="panel scanner-panel">
    <div class="scanner-copy">
      <span class="section-label">扫码核验</span>
      <h2>{{ label }}</h2>
      <p class="help">请对准现场二维码。识别后仍需核验，不会打开码中的网址。</p>
    </div>
    <video
      ref="video"
      playsinline
      muted
      :hidden="state !== 'scanning'"
      aria-label="本地相机画面"
    ></video>
    <p v-if="state === 'requesting'" role="status" class="scan-waiting">
      等待相机授权，可随时取消。未选择授权时不会自动提交。
    </p>
    <div class="scan-primary-row">
      <van-button
        type="primary"
        class="scan-primary"
        :disabled="disabled || state === 'requesting' || state === 'scanning'"
        @click="start"
        >{{ mock ? '扫一扫 / 测试相机' : '扫一扫' }}</van-button><van-button
        v-if="state === 'requesting' || state === 'scanning'"
        plain
        @click="stop"
        >停止并关闭相机</van-button
      >
    </div>
    <div class="scan-secondary">
      <label class="field"
        >识别本地二维码图片<input
          type="file"
          accept="image/*"
          :disabled="disabled"
          @change="file" /></label
      ><van-button
        v-if="mock && demoCode"
        plain
        :disabled="disabled"
        @click="recognized(demoCode!())"
        >使用预置演示码</van-button
      >
    </div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p class="safety-note">相机权限被拒绝或无法使用相机时，请联系现场负责人核验。</p>
    <p v-if="mock" class="safety-note">预置码仅用于演示，不会提交真实考勤。</p>
  </section>
</template>
