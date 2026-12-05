<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { Button as VanButton, showConfirmDialog, showDialog } from 'vant';
import { useAuth } from '../../auth/store';
import { openWecom } from '../../auth/wecom-return';
import { router } from '../../../app/router';
import { getData } from '../../../data';
import { passwordError } from '../../../shared/validation';
import { appError } from '../../../shared/errors';
import type { SelfProfile } from '../../../data/models';
import CredentialPopup from '../../../shared/components/CredentialPopup.vue';
import { onBackgroundCleanup, onSessionCleanup } from '../../../shared/storage';
import { decimal } from '../../../shared/time';
const mock = __MOCK__;
const auth = useAuth();
const home = getData().memberHome;
const profile = ref<SelfProfile>();
const profileNote = ref('');
const avatarUrl = ref('');
const unread = ref<number>();
const insuranceSummary = ref('保险摘要读取中');
const participationSummary = ref('参与摘要读取中');
const certificateSummary = ref('证书摘要读取中');
const nickname = ref('');
const nicknameMessage = ref('');
const nicknameTone = ref<'error' | 'success'>('error');
const nicknameBusy = ref(false);
const settings = ref(false);
const wecom = getData().wecom;
const wecomBound = ref<boolean>();
const wecomError = ref('');
const wecomBusy = ref(false);
async function startWecomBinding() {
  if (!wecom || wecomBusy.value) return;
  wecomError.value = '';
  wecomBusy.value = true;
  try {
    openWecom(await wecom.authorizeBinding(), 'bind');
  } catch (e) {
    wecomError.value = appError(e).message;
  } finally {
    wecomBusy.value = false;
  }
}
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
  if (wecom) {
    void wecom.bound().then(
      (bound) => {
        wecomBound.value = bound;
      },
      () => {
        wecomError.value = '暂时无法读取企业微信绑定状态';
      },
    );
  }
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
      insuranceSummary.value = parts.length ? parts.join(' · ') : '暂无统保或自购登记';
    })
    .catch(() => {
      insuranceSummary.value = '摘要暂不可读';
    });
  void getData()
    .participation.getSummary()
    .then((summary) => {
      participationSummary.value =
        summary.hours === null && summary.points === null
          ? '正式结果待认定'
          : `正式时长 ${decimal(summary.hours, '小时')} · 贡献 ${decimal(summary.points, '分')}`;
    })
    .catch(() => {
      participationSummary.value = '摘要暂不可读';
    });
  void home
    .listCertificates(1)
    .then((page) => {
      certificateSummary.value = page.total ? `共 ${page.total} 张证书` : '暂无证书记录';
    })
    .catch(() => {
      certificateSummary.value = '摘要暂不可读';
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
      title: mock ? '退出当前演示账号？' : '退出当前账号？',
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
    message.value = '密码修改流程已演示，不会更改真实账号或固定演示密码。';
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
          <span class="section-label">队员身份</span>
          <h1 id="member-name">{{ auth.member?.name ?? '未提供' }}</h1>
          <p class="member-number">队员编号：{{ auth.member?.number ?? '未提供' }}</p>
          <p class="muted">{{ auth.member?.identity ?? '未提供' }}</p>
        </div>
      </div>
      <div class="identity-meta">
        <p v-if="profile">昵称：{{ profile.nickname ?? '未设置' }}</p>
        <p v-else-if="profileNote" class="muted">{{ profileNote }}</p>
      </div>
      <router-link to="/my/participation" class="identity-hours" aria-label="参与记录">
        <span>参与记录 ›</span><strong>{{ participationSummary }}</strong>
      </router-link>
    </section>
    <nav class="panel account-section" aria-labelledby="account-records">
      <h2 id="account-records">保险与证书</h2>
      <div class="account-links">
        <router-link to="/my/insurance" aria-label="我的保险"
          ><span>我的保险</span><small>{{ insuranceSummary }}</small></router-link
        ><router-link v-if="home" to="/my/certificates" aria-label="我的证书"
          ><span>我的证书</span><small>{{ certificateSummary }}</small></router-link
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
        <router-link v-if="getData().ordinaryActivities" to="/managed/work">活动办理</router-link
        ><router-link to="/managed/activities">我负责的活动</router-link>
      </div>
    </nav>
    <nav v-if="home" class="panel account-section" aria-labelledby="account-team">
      <h2 id="account-team">队内信息</h2>
      <div class="account-links">
        <router-link to="/my/notices"
          >通知{{ unread === undefined ? '' : `（未读 ${unread}）` }}</router-link
        ><router-link to="/my/contents">队内内容</router-link
        ><router-link to="/my/team-join">入队进度</router-link>
      </div>
    </nav>
    <section class="panel account-section" aria-labelledby="account-tools">
      <h2 id="account-tools">现场与账户</h2>
      <div class="account-links">
        <button class="text-button" :disabled="codeBusy" @click="memberCode">
          {{ codeBusy ? '正在读取成员码…' : '本人成员码' }}</button><button
          class="text-button"
          :aria-expanded="settings"
          @click="settings = !settings"
        >
          账户设置</button
        ><button
          class="text-button"
          @click="
            showDialog({
              title: '使用帮助',
              message: mock
                ? '活动按场次报名和考勤。保险登记后需等待审核，现场操作后正式结果待认定。此版本只做合成演示，真实业务问题请联系管理员。'
                : '活动按场次报名和考勤，现场回执与正式认定分别展示。',
            })
          "
        >
          帮助</button
        ><router-link to="/privacy">隐私说明{{ mock ? '（演示稿）' : '' }}</router-link>
      </div>
    </section>
    <p v-if="codeError" role="alert" class="error">{{ codeError }}，请重新点击本人成员码重试。</p>
    <section v-if="settings && wecom" class="panel">
      <h2>企业微信</h2>
      <p v-if="wecomBound">已绑定，可使用该企业微信登录。</p>
      <van-button v-else-if="wecomBound === false" :loading="wecomBusy" @click="startWecomBinding">
        绑定企业微信
      </van-button>
      <p v-if="wecomError" class="error" role="alert">{{ wecomError }}</p>
    </section>
    <form v-if="settings" class="panel" @submit.prevent="change">
      <h2>修改密码{{ mock ? '（仅模拟）' : '' }}</h2>
      <p v-if="mock" class="help">请勿填写真实密码。</p>
      <label class="field"
        >{{ mock ? '原演示密码' : '原密码'
        }}<input v-model="old" type="password" autocomplete="off" /></label
      ><label class="field"
        >{{ mock ? '新演示密码' : '新密码'
        }}<input v-model="next" type="password" autocomplete="off" /></label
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
        mock ? '演示修改密码' : '修改密码'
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
      <p class="help">
        头像上传和删除使用文件接口。当前队员传输只发送 JSON
        和考勤二维码，这里不能更换或删除头像。没有可用头像时仍显示姓名字。
      </p>
    </form>
    <van-button plain class="logout-button" @click="logout">退出 / 切换账号</van-button
    ><credential-popup
      v-model:show="show"
      :payload="credential"
      :official="!mock"
      title="本人成员码"
      :description="
        mock ? '仅供本地演示现场核验，不可用于真实考勤。' : '请只交给本场负责人核验，不要转发截图。'
      "
    />
  </div>
</template>
<style scoped>
.account-page {
  gap: var(--srvf-space-sm);
}
.member-identity {
  padding: var(--srvf-space-lg) var(--srvf-space-md);
  gap: var(--srvf-space-md);
}
.identity-hours {
  display: grid;
  gap: var(--srvf-space-xxs);
  padding: var(--srvf-space-sm);
  background: var(--srvf-navy-deep);
  color: var(--srvf-text-on-inverse);
  border-radius: var(--srvf-radius-control);
}
.identity-layout {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: var(--srvf-space-md);
  align-items: center;
}
.identity-copy {
  min-width: 0;
  display: grid;
  gap: 3px;
}
.identity-copy h1 {
  font-size: var(--srvf-text-xxl);
  letter-spacing: -0.01em;
}
.member-number {
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.avatar {
  width: 64px;
  height: 64px;
  display: grid;
  place-items: center;
  background: var(--srvf-navy-deep);
  color: var(--srvf-text-on-inverse);
  border-radius: 18px;
  font-size: 24px;
  font-weight: 750;
}
.avatar-photo {
  object-fit: cover;
}
.identity-meta {
  border-top: var(--srvf-hairline) solid var(--srvf-border-default);
  padding-top: var(--srvf-space-sm);
  color: var(--srvf-fg-muted);
  font-size: var(--srvf-text-sm);
}
.account-section {
  padding: var(--srvf-space-xxs) var(--srvf-space-md);
  gap: 0;
}
.account-section > h2 {
  padding: var(--srvf-space-sm) 0 var(--srvf-space-xs);
  color: var(--srvf-fg-muted);
  font-size: 13px;
  font-weight: 650;
}
.account-links {
  display: grid;
}
.account-links > a,
.account-links > button {
  justify-self: stretch;
  width: 100%;
  min-height: 52px;
  padding: 10px 0;
  color: var(--srvf-fg-default);
  font-size: var(--srvf-text-base);
  font-weight: 560;
  text-align: left;
  border-bottom: var(--srvf-hairline) solid var(--srvf-border-default);
  border-radius: 0;
}
.account-links > a {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: var(--srvf-space-sm);
  align-items: center;
}
.account-links > a > span {
  font-weight: 620;
}
.account-links > a > small {
  grid-column: 1;
  margin-top: 2px;
  color: var(--srvf-fg-muted);
  font-size: 12px;
  line-height: 1.45;
}
.account-links > button {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.account-links > :last-child {
  border-bottom: 0;
}
.account-links > a::after,
.account-links > button::after {
  content: '';
  grid-column: 2;
  grid-row: 1 / span 2;
  align-self: center;
  width: 8px;
  height: 8px;
  margin-right: 4px;
  border-top: 1.5px solid var(--srvf-fg-muted);
  border-right: 1.5px solid var(--srvf-fg-muted);
  transform: rotate(45deg);
  flex-shrink: 0;
}
.account-links > button[aria-expanded='true']::after {
  transform: rotate(135deg);
}
.account-links > button:disabled {
  color: var(--srvf-fg-muted);
}
.logout-button {
  margin-top: var(--srvf-space-xs);
}
</style>
