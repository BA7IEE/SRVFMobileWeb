<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Button as VanButton, Field as VanField, Form as VanForm } from 'vant';
import { safeTarget } from '../../../app/router/safe-target';
import { getData } from '../../../data';
import { appError } from '../../../shared/errors';
import { newPasswordError } from '../../../shared/validation';

const route = useRoute();
const recovery = getData().passwordRecovery;
const phone = ref('');
const code = ref('');
const password = ref('');
const confirmation = ref('');
const error = ref('');
const notice = ref('');
const resetResult = ref<'1' | 'unknown'>();
const done = computed(() => resetResult.value === '1');
const pending = ref<'send' | 'reset'>();
const seconds = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;
let left = false;

const loginTarget = computed(() => ({
  name: 'login',
  query: { returnTo: safeTarget(route.query.returnTo), passwordReset: resetResult.value },
}));
watch(
  () => phone.value.trim(),
  () => {
    code.value = '';
    notice.value = '';
    error.value = '';
  },
);
onUnmounted(() => {
  left = true;
  clearInterval(timer);
});

function validPhone() {
  if (/^1[3-9]\d{9}$/.test(phone.value.trim())) return true;
  error.value = '请输入账号绑定的大陆手机号';
  return false;
}
function startCooldown() {
  // Same-phone send interval in the pinned API; the service enforces all limits.
  const until = Date.now() + 60_000;
  seconds.value = 60;
  timer = setInterval(() => {
    seconds.value = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    if (!seconds.value) clearInterval(timer);
  }, 1000);
}
async function sendCode() {
  if (!recovery || pending.value || seconds.value || !validPhone()) return;
  pending.value = 'send';
  error.value = '';
  notice.value = '';
  try {
    const expires = await recovery.sendCode(phone.value.trim());
    if (left) return;
    code.value = '';
    notice.value = `若该手机号已绑定可用账号，将收到短信。验证码有效期为 ${expires} 秒。`;
    startCooldown();
  } catch (cause) {
    if (left) return;
    const failure = appError(cause);
    if (failure.kind === 'result-unknown' || failure.kind === 'contract-mismatch') {
      error.value = '未能确认短信是否发送。如已收到可直接填写，否则请稍后重试。';
      startCooldown();
    } else {
      error.value = failure.message;
    }
  } finally {
    pending.value = undefined;
  }
}
async function reset() {
  if (!recovery || pending.value || done.value || !validPhone()) return;
  error.value = /^\d{6}$/.test(code.value.trim())
    ? newPasswordError(password.value, confirmation.value)
    : '请输入 6 位数字验证码';
  if (error.value) return;
  pending.value = 'reset';
  try {
    await recovery.reset(phone.value.trim(), code.value.trim(), password.value);
    code.value = password.value = confirmation.value = phone.value = '';
    resetResult.value = '1';
  } catch (cause) {
    const failure = appError(cause);
    if (failure.kind === 'result-unknown' || failure.kind === 'contract-mismatch') {
      resetResult.value = 'unknown';
      error.value = '未能确认是否已重设。请先返回登录尝试新密码；若未生效，请重新获取验证码。';
    } else {
      error.value = failure.message;
    }
  } finally {
    pending.value = undefined;
  }
}
</script>

<template>
  <div class="page">
    <section class="panel" aria-labelledby="password-recovery-title">
      <h1 id="password-recovery-title">重设队员账号密码</h1>
      <p v-if="done" role="status">密码已重设，请返回登录并使用新密码。</p>
      <p v-else-if="!recovery" role="alert">暂不支持自助找回，请联系管理员。</p>
      <van-form v-else class="recovery-form" @submit="reset">
        <p class="help">请使用账号已绑定的手机号验证身份。</p>
        <van-field
          v-model="phone"
          name="phone"
          label="手机号"
          type="tel"
          inputmode="numeric"
          autocomplete="tel-national"
          maxlength="11"
          :disabled="Boolean(pending)"
        />
        <van-button
          native-type="button"
          block
          :disabled="Boolean(pending) || seconds > 0"
          :loading="pending === 'send'"
          @click="sendCode"
          >{{ seconds ? `${seconds} 秒后可重发` : '获取验证码' }}</van-button
        >
        <p v-if="notice" class="help" role="status">{{ notice }}</p>
        <van-field
          v-model="code"
          name="code"
          label="短信验证码"
          type="tel"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="6"
          :disabled="Boolean(pending)"
        />
        <van-field
          v-model="password"
          name="newPassword"
          label="新密码"
          type="password"
          autocomplete="new-password"
          maxlength="128"
          placeholder="8—128 位，包含字母和数字"
          :disabled="Boolean(pending)"
        />
        <van-field
          v-model="confirmation"
          name="confirmation"
          label="确认新密码"
          type="password"
          autocomplete="new-password"
          maxlength="128"
          :disabled="Boolean(pending)"
        />
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <van-button
          type="primary"
          native-type="submit"
          block
          :loading="pending === 'reset'"
          :disabled="Boolean(pending)"
          >重设密码</van-button
        >
      </van-form>
      <router-link class="text-button" :to="loginTarget" replace>返回登录</router-link>
    </section>
  </div>
</template>

<style scoped>
.recovery-form {
  display: grid;
  gap: var(--srvf-space-xs);
}
</style>
