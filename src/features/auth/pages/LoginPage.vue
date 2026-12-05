<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { Button as VanButton, Form as VanForm, Field as VanField, showDialog } from 'vant';
import { useAuth } from '../store';
import { claimWecomAutoLogin, inWecom, openWecom } from '../wecom-return';
import { getData } from '../../../data';
import { router } from '../../../app/router';
import { safeTarget } from '../../../app/router/safe-target';
import { loginErrors } from '../../../shared/validation';
import { appError } from '../../../shared/errors';
const route = useRoute();
const auth = useAuth();
const account = ref('');
const password = ref('');
const showPassword = ref(false);
const loading = ref(false);
const submitted = ref(false);
const composing = ref(false);
const error = ref('');
const errors = computed(() =>
  submitted.value ? loginErrors(account.value, password.value) : { account: '', password: '' },
);
const mock = __MOCK__;
const choices = getData().auth.getLoginOptions();
const recovery = getData().passwordRecovery;
const wecom = getData().wecom;
const wecomBrowser = inWecom();
const openingWecom = ref(false);
const resetConfirmed = computed(() => route.query.passwordReset === '1');
const resetUnconfirmed = computed(() => route.query.passwordReset === 'unknown');
onMounted(() => {
  if (
    wecom &&
    !resetConfirmed.value &&
    !resetUnconfirmed.value &&
    ['anonymous', 'expired'].includes(auth.state) &&
    claimWecomAutoLogin()
  )
    void startWecom();
});
async function startWecom() {
  if (!wecom || loading.value) return;
  loading.value = true;
  error.value = '';
  openingWecom.value = true;
  try {
    const returnTo = safeTarget(route.query.returnTo);
    const url = await wecom.authorizeLogin(returnTo);
    if (router.currentRoute.value.name === 'login' && !auth.ready)
      openWecom(url, 'login', returnTo);
  } catch (e) {
    error.value = appError(e).message;
    openingWecom.value = false;
  } finally {
    loading.value = false;
  }
}
async function submit() {
  if (composing.value || loading.value) return;
  submitted.value = true;
  error.value = '';
  const e = loginErrors(account.value, password.value);
  if (e.account || e.password) return;
  loading.value = true;
  try {
    await auth.login(account.value.trim(), password.value);
    password.value = '';
    await router.replace(
      auth.state === 'blocked' ? '/system/blocked' : safeTarget(route.query.returnTo),
    );
  } catch (e) {
    error.value = appError(e).message;
  } finally {
    loading.value = false;
  }
}
function choose(value: (typeof choices)[number]) {
  account.value = value.account;
  password.value = value.password ?? '';
}
</script>
<template>
  <div class="page login-page">
    <section class="login-hero" aria-labelledby="login-hero-title">
      <div class="login-crest" aria-hidden="true"><span>SRVF</span></div>
      <p class="login-kicker">深圳公益救援队 · 队员移动端</p>
      <h1 id="login-hero-title"><span>每一次行动，</span><span>从这里开始</span></h1>
      <p class="login-subline">确认身份后，查看活动、报名与现场考勤。</p>
    </section>
    <div v-if="mock" class="notice demo-notice">
      仅演示账号，请勿输入真实密码。此处不连接真实认证服务。
    </div>
    <section class="panel login-panel" aria-labelledby="login-title">
      <div class="login-panel-heading">
        <h2 id="login-title">登录队员端</h2>
        <p class="help">使用队员账号继续。输入错误会在对应字段下方说明。</p>
      </div>
      <p v-if="openingWecom" role="status">正在通过企业微信登录…</p>
      <p v-else-if="route.query.wecomBound === '1' && !wecomBrowser" role="status">
        绑定已完成，请在企业微信内重新打开队员端。
      </p>
      <van-form
        v-show="!openingWecom"
        class="login-form"
        @submit="submit"
        @compositionstart="composing = true"
        @compositionend="composing = false"
        ><van-field
          v-model="account"
          label="账号"
          name="account"
          autocomplete="off"
          :placeholder="mock ? '请输入演示账号' : '请输入账号'"
          :error-message="errors.account"
          :show-error-message="true"
        /><van-field
          v-model="password"
          label="密码"
          name="password"
          autocomplete="off"
          :type="showPassword ? 'text' : 'password'"
          :placeholder="mock ? '请输入演示密码' : '请输入密码'"
          :error-message="errors.password"
          :show-error-message="true"
        /><label class="check-label"
          ><input v-model="showPassword" type="checkbox" />显示密码</label
        >
        <p v-if="error || auth.message" role="alert" class="error">{{ error || auth.message }}</p>
        <van-button
          type="primary"
          native-type="submit"
          block
          :loading="loading"
          :disabled="loading"
          >{{ mock ? '演示登录' : '登录' }}</van-button
        ></van-form
      ><van-button v-if="wecom && !openingWecom" block :disabled="loading" @click="startWecom"
        >企业微信登录</van-button
      >
      <router-link
        v-if="recovery && !openingWecom"
        class="text-button login-help"
        :to="{ name: 'password-recovery', query: { returnTo: safeTarget(route.query.returnTo) } }"
        >忘记密码</router-link
      >
      <p v-if="resetConfirmed" role="status">请使用新密码登录。</p>
      <p v-else-if="resetUnconfirmed" role="status">未能确认是否已重设。请先尝试使用新密码登录。</p>
      <button
        class="text-button login-help"
        @click="
          showDialog({
            title: '登录帮助',
            message: !mock
              ? '请使用队员账号和密码。如无法登录，请联系管理员。'
              : '仅可使用下方合成账号，选择后填入演示密码。正式登录方式待接线确认；本阶段不发送短信或重置真实密码。',
          })
        "
      >
        登录遇到问题
      </button>
    </section>
    <section v-if="choices.length" class="panel demo-identity-panel">
      <div class="panel-heading demo-identity-heading">
        <div>
          <h2>选择演示身份</h2>
          <p class="help">选择后填入表单，再点击演示登录。</p>
        </div>
        <span class="demo-password">密码 {{ choices[0]?.password }}</span>
      </div>
      <div class="identity-list">
        <button
          v-for="item in choices"
          :key="item.id"
          class="identity-option"
          type="button"
          @click="choose(item)"
        >
          <strong>{{ item.label }}</strong><span class="muted">{{ item.account }}</span>
        </button>
      </div>
    </section>
    <router-link to="/privacy" class="text-button login-privacy"
      >协议与隐私说明{{ mock ? '（演示稿）' : '' }}</router-link
    >
  </div>
</template>
<style scoped>
.login-page {
  padding-top: var(--srvf-space-xxl);
}
.login-hero {
  display: grid;
  gap: var(--srvf-space-sm);
  padding: var(--srvf-space-md) 2px var(--srvf-space-lg);
}
.login-crest {
  width: 56px;
  height: 56px;
  display: grid;
  place-items: center;
  border-radius: 14px;
  background: var(--srvf-navy-deep);
  color: var(--srvf-text-on-inverse);
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.08em;
  position: relative;
}
.login-kicker {
  margin-top: var(--srvf-space-xs);
  color: var(--srvf-fg-muted);
  font-size: var(--srvf-text-sm);
  font-weight: 600;
}
.login-hero h1 {
  font-size: var(--srvf-text-display);
  line-height: 1.18;
  letter-spacing: -0.02em;
}
.login-hero h1 span {
  display: block;
}
.login-subline {
  color: var(--srvf-fg-muted);
  font-size: 15px;
  line-height: 1.65;
}
.demo-notice {
  border-left-color: var(--srvf-border-strong);
  background: var(--srvf-bg-subtle);
  color: var(--srvf-fg-muted);
}
.login-panel {
  gap: var(--srvf-space-md);
  padding: var(--srvf-space-lg) var(--srvf-space-md);
}
.login-panel-heading {
  display: grid;
  gap: var(--srvf-space-xxs);
}
.login-form {
  display: grid;
  gap: var(--srvf-space-xs);
}
.login-help {
  justify-self: start;
}
.demo-identity-panel {
  padding-top: var(--srvf-space-lg);
}
.demo-identity-heading {
  align-items: start;
}
.demo-identity-heading > div {
  display: grid;
  gap: var(--srvf-space-xxs);
}
.demo-password {
  flex-shrink: 0;
  border: var(--srvf-hairline) solid var(--srvf-border-default);
  border-radius: var(--srvf-radius-pill);
  padding: 3px 9px;
  color: var(--srvf-fg-muted);
  font-size: var(--srvf-text-xs);
  font-variant-numeric: tabular-nums;
}
.identity-list {
  display: grid;
  border-top: var(--srvf-hairline) solid var(--srvf-border-default);
}
.identity-option {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--srvf-space-xs);
  align-items: center;
  min-height: 52px;
  padding: var(--srvf-space-xs) 0;
  border: 0;
  border-bottom: var(--srvf-hairline) solid var(--srvf-border-default);
  background: transparent;
  color: var(--srvf-fg-default);
  text-align: left;
}
.identity-option:active {
  background: var(--srvf-bg-subtle);
}
.identity-option strong {
  font-size: 15px;
  font-weight: 650;
}
.identity-option span {
  font-size: var(--srvf-text-xs);
  font-variant-numeric: tabular-nums;
}
.login-privacy {
  justify-self: center;
}
</style>
