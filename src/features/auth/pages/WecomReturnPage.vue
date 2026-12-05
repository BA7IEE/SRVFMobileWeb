<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { getData } from '../../../data';
import { appError } from '../../../shared/errors';
import { safeTarget } from '../../../app/router/safe-target';
import { useAuth } from '../store';
import { takeWecomReturn } from '../wecom-return';

const result = takeWecomReturn();
const auth = useAuth();
const router = useRouter();
const busy = ref(false);
const error = ref('');
const password = ref('');
const confirmBinding = ref(false);

onMounted(async () => {
  if (!result) {
    error.value = '本次授权已取消、失效，或不是从当前浏览器发起。请返回后重试。';
    return;
  }
  if (result.purpose === 'bind') {
    if (auth.ready) confirmBinding.value = true;
    else error.value = '原队员账号的会话已失效。请重新登录，再发起绑定。';
    return;
  }
  busy.value = true;
  try {
    const target = await auth.loginWecom(result.code, result.state);
    await router.replace(auth.state === 'blocked' ? '/system/blocked' : safeTarget(target));
  } catch (e) {
    error.value = appError(e).message;
  } finally {
    busy.value = false;
  }
});

async function bind() {
  const wecom = getData().wecom;
  if (!result || !wecom || !auth.ready || !password.value || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const bound = await wecom.bind(result.code, result.state, password.value);
    if (!bound || !(await wecom.bound())) throw new Error('未能核对绑定结果，请在「我的」查看');
    await auth.logout({ allowWecomAutoLogin: true });
    await router.replace({ name: 'login', query: { wecomBound: '1', returnTo: '/my' } });
  } catch (e) {
    error.value = appError(e).message;
    confirmBinding.value = false;
  } finally {
    password.value = '';
    busy.value = false;
  }
}
</script>
<template>
  <div class="page">
    <section class="panel">
      <h1>企业微信授权</h1>
      <p v-if="busy" role="status">正在核对授权，请稍候…</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <form v-if="confirmBinding" @submit.prevent="bind">
        <label for="wecom-current-password">输入密码确认绑定</label>
        <input
          id="wecom-current-password"
          v-model="password"
          type="password"
          autocomplete="current-password"
          required
          :disabled="busy"
        />
        <button type="submit" :disabled="busy">确认绑定</button>
      </form>
      <router-link
        v-if="!busy"
        :to="
          auth.ready ? '/my' : { name: 'login', query: { returnTo: safeTarget(result?.returnTo) } }
        "
      >
        {{ auth.ready ? '返回我的' : '使用队员账号登录' }}
      </router-link>
    </section>
  </div>
</template>
