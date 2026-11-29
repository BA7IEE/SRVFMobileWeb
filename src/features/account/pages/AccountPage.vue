<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { Button as VanButton, Icon as VanIcon, showConfirmDialog, showDialog } from 'vant';
import { useAuth } from '../../auth/store';
import { router } from '../../../app/router';
import { getData } from '../../../data';
import { passwordError } from '../../../shared/validation';
import { appError } from '../../../shared/errors';
import type { SelfProfile } from '../../../data/models';
import CredentialPopup from '../../../shared/components/CredentialPopup.vue';
import { onBackgroundCleanup, onSessionCleanup } from '../../../shared/storage';
const mock = __MOCK__;
const copy = __MOCK__
  ? {
      logout: '退出当前演示账号？',
      passwordDone: '密码修改流程已演示，不会更改真实账号或固定演示密码。',
      help: '活动按场次报名和考勤。保险登记后需等待审核，现场操作后正式结果待认定。此版本只做合成演示，真实业务问题请联系管理员。',
      privacySuffix: '（演示稿）',
      passwordSuffix: '（仅模拟）',
      oldPassword: '原演示密码',
      newPassword: '新演示密码',
      submitPassword: '演示修改密码',
      credential: '仅供本地演示现场核验，不可用于真实考勤。',
      passwordHelp: '请勿填写真实密码。',
    }
  : {
      logout: '退出当前账号？',
      passwordDone: '',
      help: '活动按场次报名和考勤，现场回执与正式认定分别展示。',
      privacySuffix: '',
      passwordSuffix: '',
      oldPassword: '原密码',
      newPassword: '新密码',
      submitPassword: '修改密码',
      credential: '请只交给本场负责人核验，不要转发截图。',
      passwordHelp: '修改成功后需要重新登录。',
    };
const auth = useAuth();
const home = getData().memberHome;
const profile = ref<SelfProfile>();
const profileNote = ref('');
const avatarUrl = ref('');
const unread = ref<number>();
const insuranceSummary = ref('读取中…');
// 只展示服务端已有数字：读取中为 …，读不到为 —，未认定为 待认定，0 就显示 0。
const hoursFigure = ref('…');
const pointsFigure = ref('…');
const certificateFigure = ref('…');
const nickname = ref('');
const nicknameMessage = ref('');
const nicknameTone = ref<'error' | 'success'>('error');
const nicknameBusy = ref(false);
const settings = ref(false);
const old = ref('');
const next = ref('');
const repeat = ref('');
const message = ref('');
const messageTone = ref<'error' | 'success'>('error');
const busy = ref(false);
const show = ref(false);
const credential = ref<string>();
const codeBusy = ref(false);
const codeError = ref('');
let codeGeneration = 0;
let active = true;
function clearCode() {
  codeGeneration++;
  credential.value = undefined;
  show.value = false;
  codeBusy.value = false;
}
const unregisterBackground = onBackgroundCleanup(clearCode);
const unregisterSession = onSessionCleanup(() => {
  active = false;
  clearCode();
});
onMounted(() => {
  if (!home) return;
  void home
    .getProfile()
    .then((value) => {
      profile.value = value;
      nickname.value = value.nickname ?? '';
    })
    .catch((e) => {
      profileNote.value = appError(e).message;
    });
  void home
    .getAvatar()
    .then((value) => {
      if (!value?.accessUrl?.startsWith('https://')) return;
      if (value.expiresAt && Date.parse(value.expiresAt) <= Date.now()) return;
      avatarUrl.value = value.accessUrl;
    })
    .catch(() => {
      avatarUrl.value = '';
    });
  void home.unreadCount().then(
    (value) => {
      unread.value = value;
    },
    () => {
      unread.value = undefined;
    },
  );
  void getData()
    .insurance.getMyOverview()
    .then((overview) => {
      const parts: string[] = [];
      if (overview.team === null) parts.push('统保待确认');
      else if (overview.team.length) parts.push(`统保 ${overview.team.length} 项`);
      if (overview.self.length) parts.push(`自购 ${overview.self.length} 项`);
      const pending = overview.self.filter((item) => item.review === 'pending').length;
      if (pending) parts.push(`待审核 ${pending} 项`);
      insuranceSummary.value = parts.length ? parts.join('，') : '暂无统保或自购登记';
    })
    .catch(() => {
      insuranceSummary.value = '暂时读不到';
    });
  void getData()
    .participation.getSummary()
    .then((summary) => {
      hoursFigure.value = summary.hours ?? '待认定';
      pointsFigure.value = summary.points ?? '待认定';
    })
    .catch(() => {
      hoursFigure.value = '—';
      pointsFigure.value = '—';
    });
  void home
    .listCertificates(1)
    .then((page) => {
      certificateFigure.value = String(page.total);
    })
    .catch(() => {
      certificateFigure.value = '—';
    });
});
async function saveNickname() {
  if (!home || nicknameBusy.value) return;
  nicknameBusy.value = true;
  nicknameMessage.value = '';
  try {
    profile.value = await home.updateNickname(nickname.value);
    nickname.value = profile.value.nickname ?? '';
    nicknameTone.value = 'success';
    nicknameMessage.value = '昵称已保存。';
  } catch (e) {
    nicknameTone.value = 'error';
    nicknameMessage.value = appError(e).message;
  } finally {
    nicknameBusy.value = false;
  }
}
onUnmounted(() => {
  active = false;
  clearCode();
  unregisterBackground();
  unregisterSession();
});
async function logout() {
  try {
    await showConfirmDialog({
      title: copy.logout,
      message:
        '将清理当前账号的临时资料、草稿、二维码与设备资源。未确认操作需重新登录后从原记录核对。',
    });
  } catch {
    return;
  }
  try {
    await auth.logout();
  } catch {
    await showDialog({ message: '本机已退出，服务器撤销回执未收到。下次登录时会再次确认退出。' });
  }
  await router.replace('/login');
}
async function change() {
  if (busy.value) return;
  message.value = passwordError(old.value, next.value, repeat.value);
  messageTone.value = 'error';
  if (message.value) return;
  busy.value = true;
  try {
    await getData().auth.changePassword(old.value, next.value);
    old.value = '';
    next.value = '';
    repeat.value = '';
    if (!mock) {
      await auth.logout();
      await router.replace('/login');
      return;
    }
    messageTone.value = 'success';
    message.value = copy.passwordDone;
  } catch (e) {
    messageTone.value = 'error';
    message.value = appError(e).message;
  } finally {
    busy.value = false;
  }
}
async function memberCode() {
  if (codeBusy.value) return;
  codeBusy.value = true;
  codeError.value = '';
  const generation = codeGeneration;
  try {
    const value = await getData().attendance.getMemberCredential();
    if (active && generation === codeGeneration) {
      credential.value = value;
      show.value = true;
    }
  } catch (e) {
    if (active && generation === codeGeneration) codeError.value = appError(e).message;
  } finally {
    if (active && generation === codeGeneration) codeBusy.value = false;
  }
}
</script>
<template>
  <div class="page account-page">
    <section class="panel member-identity" aria-labelledby="member-name">
      <div class="identity-layout">
        <img v-if="avatarUrl" class="avatar avatar-photo" :src="avatarUrl" alt="" />
        <span v-else class="avatar" aria-hidden="true">{{
          auth.member?.name?.slice(-1) ?? '队'
        }}</span>
        <div class="identity-copy">
          <h1 id="member-name">{{ auth.member?.name ?? '未提供' }}</h1>
          <p class="member-number">
            队员编号 {{ auth.member?.number ?? '未提供'
            }}<span v-if="auth.member?.identity"> · {{ auth.member.identity }}</span>
          </p>
          <p v-if="profile" class="muted">昵称：{{ profile.nickname ?? '未设置' }}</p>
          <p v-else-if="profileNote" class="muted">{{ profileNote }}</p>
        </div>
      </div>
      <button class="member-code-button" :disabled="codeBusy" @click="memberCode">
        <van-icon name="qr" aria-hidden="true" />{{ codeBusy ? '正在读取成员码…' : '出示成员码' }}
      </button>
      <p class="member-code-hint">现场核验身份时，交给本场负责人扫码。</p>
    </section>
    <p v-if="codeError" role="alert" class="error">{{ codeError }}，请再点一次「出示成员码」。</p>
    <nav class="figure-strip" aria-label="我的记录摘要">
      <router-link to="/my/participation"
        ><strong>{{ hoursFigure }}<small>小时</small></strong
        ><span>认定时长</span></router-link
      ><router-link to="/my/participation"
        ><strong>{{ pointsFigure }}<small>分</small></strong
        ><span>贡献值</span></router-link
      ><router-link v-if="home" to="/my/certificates"
        ><strong>{{ certificateFigure }}</strong
        ><span>证书</span></router-link
      >
    </nav>
    <nav class="panel account-section" aria-labelledby="account-records">
      <h2 id="account-records">记录与保障</h2>
      <div class="account-links">
        <router-link to="/my/insurance" aria-label="我的保险"
          ><van-icon name="shield-o" aria-hidden="true" /><span>我的保险</span
          ><small>{{ insuranceSummary }}</small></router-link
        ><router-link to="/my/participation" aria-label="参与记录"
          ><van-icon name="clock-o" aria-hidden="true" /><span>参与记录</span></router-link
        ><router-link v-if="home" to="/my/certificates" aria-label="我的证书"
          ><van-icon name="award-o" aria-hidden="true" /><span>我的证书</span></router-link
        >
      </div>
    </nav>
    <nav v-if="home" class="panel account-section" aria-labelledby="account-team">
      <h2 id="account-team">队内信息</h2>
      <div class="account-links">
        <router-link to="/my/notices"
          ><van-icon name="bell" aria-hidden="true" /><span>通知</span
          ><em v-if="unread" class="unread-count">{{ unread }} 条未读</em></router-link
        ><router-link to="/my/contents"
          ><van-icon name="description" aria-hidden="true" /><span>队内内容</span></router-link
        ><router-link to="/my/team-join"
          ><van-icon name="flag-o" aria-hidden="true" /><span>入队进度</span></router-link
        >
      </div>
    </nav>
    <nav
      v-if="auth.member?.managed"
      class="panel account-section"
      aria-labelledby="account-managed"
    >
      <h2 id="account-managed">负责工作</h2>
      <div class="account-links">
        <router-link v-if="getData().ordinaryActivities" to="/managed/work"
          ><van-icon name="todo-list-o" aria-hidden="true" /><span>活动办理</span></router-link
        ><router-link to="/managed/activities"
          ><van-icon name="manager-o" aria-hidden="true" /><span>我负责的活动</span></router-link
        >
      </div>
    </nav>
    <section class="panel account-section" aria-labelledby="account-tools">
      <h2 id="account-tools">账户</h2>
      <div class="account-links">
        <button class="text-button" :aria-expanded="settings" @click="settings = !settings">
          <van-icon name="setting-o" aria-hidden="true" /><span>账户设置</span></button
        ><button class="text-button" @click="showDialog({ title: '使用帮助', message: copy.help })">
          <van-icon name="question-o" aria-hidden="true" /><span>帮助</span></button
        ><router-link to="/privacy"
          ><van-icon name="info-o" aria-hidden="true" /><span
            >隐私说明{{ copy.privacySuffix }}</span
          ></router-link
        >
      </div>
    </section>
    <form v-if="settings" class="panel" @submit.prevent="change">
      <h2>修改密码{{ copy.passwordSuffix }}</h2>
      <p class="help">{{ copy.passwordHelp }}</p>
      <label class="field"
        >{{ copy.oldPassword }}<input v-model="old" type="password" autocomplete="off" /></label
      ><label class="field"
        >{{ copy.newPassword }}<input v-model="next" type="password" autocomplete="off" /></label
      ><label class="field"
        >再次输入新密码<input v-model="repeat" type="password" autocomplete="off"
      /></label>
      <p
        v-if="message"
        :class="messageTone === 'success' ? 'success' : 'error'"
        :role="messageTone === 'success' ? 'status' : 'alert'"
      >
        {{ message }}
      </p>
      <van-button type="primary" native-type="submit" :loading="busy">{{
        copy.submitPassword
      }}</van-button>
    </form>
    <form v-if="settings && home" class="panel" @submit.prevent="saveNickname">
      <h2>昵称</h2>
      <label class="field"
        >昵称<input v-model="nickname" maxlength="50" autocomplete="nickname"
      /></label>
      <p
        v-if="nicknameMessage"
        :class="nicknameTone === 'success' ? 'success' : 'error'"
        :role="nicknameTone === 'success' ? 'status' : 'alert'"
      >
        {{ nicknameMessage }}
      </p>
      <van-button type="primary" native-type="submit" :loading="nicknameBusy">保存昵称</van-button>
      <p class="help">这里暂时不能更换或删除头像。没有头像时显示姓名的最后一个字。</p>
    </form>
    <van-button plain class="logout-button" @click="logout">退出 / 切换账号</van-button
    ><credential-popup
      v-model:show="show"
      :payload="credential"
      :official="!mock"
      title="我的成员码"
      :description="copy.credential"
    />
  </div>
</template>
<style scoped>
.account-page {
  gap: var(--srvf-space-md);
}
.member-identity {
  padding: var(--srvf-space-lg) var(--srvf-space-md) var(--srvf-space-md);
  gap: var(--srvf-space-md);
}
.identity-layout {
  display: grid;
  grid-template-columns: 60px minmax(0, 1fr);
  gap: var(--srvf-space-md);
  align-items: center;
}
.identity-copy {
  min-width: 0;
  display: grid;
  gap: 2px;
}
.identity-copy h1 {
  font-size: var(--srvf-text-xl);
  letter-spacing: -0.01em;
}
.member-number {
  color: var(--srvf-fg-default);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.avatar {
  width: 60px;
  height: 60px;
  display: grid;
  place-items: center;
  background: var(--srvf-navy-deep);
  color: var(--srvf-text-on-inverse);
  border-radius: 16px;
  font-size: 24px;
  font-weight: 750;
}
.avatar-photo {
  object-fit: cover;
}
.member-code-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--srvf-space-xs);
  width: 100%;
  min-height: 48px;
  border: 1px solid var(--srvf-navy);
  border-radius: 12px;
  background: var(--srvf-navy-tint);
  color: var(--srvf-navy-deep);
  font-size: var(--srvf-text-base);
  font-weight: 700;
}
.member-code-button .van-icon {
  font-size: 20px;
}
.member-code-button:active {
  background: var(--srvf-bg-pressed);
}
.member-code-button:disabled {
  border-color: var(--srvf-border-strong);
  background: var(--srvf-bg-subtle);
  color: var(--srvf-fg-muted);
}
.member-code-hint {
  margin-top: calc(var(--srvf-space-sm) * -1);
  color: var(--srvf-fg-muted);
  font-size: 12px;
  text-align: center;
}
.figure-strip {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  border: var(--srvf-hairline) solid var(--srvf-border-default);
  border-radius: 16px;
  background: var(--srvf-bg-surface);
  overflow: hidden;
}
.figure-strip > a {
  display: grid;
  align-content: center;
  gap: 2px;
  min-height: 72px;
  padding: var(--srvf-space-sm) var(--srvf-space-xs);
  color: var(--srvf-fg-default);
  text-align: center;
}
.figure-strip > a + a {
  border-left: var(--srvf-hairline) solid var(--srvf-border-default);
}
.figure-strip > a:active {
  background: var(--srvf-bg-subtle);
}
.figure-strip strong {
  font-size: 22px;
  font-weight: 760;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.figure-strip strong small {
  margin-left: 2px;
  font-size: 12px;
  font-weight: 500;
  color: var(--srvf-fg-muted);
}
.figure-strip span {
  color: var(--srvf-fg-muted);
  font-size: 12px;
  line-height: 1.4;
}
.account-section {
  padding: var(--srvf-space-xxs) var(--srvf-space-md);
  gap: 0;
}
.account-section > h2 {
  padding: var(--srvf-space-sm) 0 var(--srvf-space-xxs);
  color: var(--srvf-fg-muted);
  font-size: 13px;
  font-weight: 650;
}
.account-links {
  display: grid;
}
.account-links > a,
.account-links > button {
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) auto auto;
  column-gap: var(--srvf-space-sm);
  align-items: center;
  justify-self: stretch;
  width: 100%;
  min-height: 52px;
  padding: 10px 0;
  color: var(--srvf-fg-default);
  font-size: var(--srvf-text-base);
  font-weight: 600;
  text-align: left;
  border-bottom: var(--srvf-hairline) solid var(--srvf-border-default);
  border-radius: 0;
}
.account-links .van-icon {
  grid-column: 1;
  grid-row: 1 / span 2;
  color: var(--srvf-navy);
  font-size: 20px;
}
.account-links span {
  grid-column: 2;
}
.account-links small {
  grid-column: 2;
  margin-top: 1px;
  color: var(--srvf-fg-muted);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.45;
}
.unread-count {
  grid-column: 3;
  grid-row: 1;
  padding: 0 8px;
  border-radius: var(--srvf-radius-pill);
  background: var(--srvf-red);
  color: var(--srvf-accent-on-primary);
  font-size: 12px;
  font-style: normal;
  font-weight: 700;
  line-height: 20px;
  white-space: nowrap;
}
.account-links > :last-child {
  border-bottom: 0;
}
.account-links > a::after,
.account-links > button::after {
  content: '';
  grid-column: 4;
  grid-row: 1 / span 2;
  width: 8px;
  height: 8px;
  margin-right: 4px;
  border-top: 1.5px solid var(--srvf-fg-muted);
  border-right: 1.5px solid var(--srvf-fg-muted);
  transform: rotate(45deg);
}
.account-links > button[aria-expanded='true']::after {
  transform: rotate(135deg);
}
.logout-button {
  margin-top: var(--srvf-space-xs);
}
</style>
