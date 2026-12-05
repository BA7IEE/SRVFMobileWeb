import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { getData } from '../../data';
import type { CurrentMember, Session } from '../../data/models';
import { appError, fail } from '../../shared/errors';
import { cleanupSession } from '../../shared/storage';
import { setWecomAutoLoginAllowed } from './wecom-return';
export type AuthState =
  | 'initializing'
  | 'anonymous'
  | 'authenticated'
  | 'refreshing'
  | 'expired'
  | 'blocked'
  | 'unavailable';
export const useAuth = defineStore('auth', () => {
  const state = ref<AuthState>('initializing');
  const member = shallowRef<CurrentMember>();
  const session = shallowRef<Session>();
  const message = ref('');
  const epoch = ref(0);
  const revision = ref(0);
  let restore: Promise<void> | undefined;
  let initialized = false;
  let refreshing: Promise<void> | undefined;
  const ready = computed(
    () =>
      ['authenticated', 'refreshing'].includes(state.value) && member.value?.admission === 'active',
  );
  function clear() {
    epoch.value++;
    member.value = undefined;
    session.value = undefined;
    refreshing = undefined;
    restore = undefined;
    initialized = true;
    revision.value++;
    cleanupSession();
  }
  async function identify(s: Session, id: number, rechecking = false) {
    const current = () => id === epoch.value && (!rechecking || session.value === s);
    if (!current()) return;
    const m = await getData().auth.getCurrentMember(s);
    if (!current()) return;

    if (m.admission !== 'active') {
      clear();
      const blockedEpoch = epoch.value;
      member.value = { ...m, managed: false };
      state.value = 'blocked';
      await getData().auth.logout();
      return blockedEpoch;
    }
    const cap = await getData().auth.getCapabilities(s);
    if (!current()) return;
    session.value = s;
    member.value = { ...m, managed: cap.managed };
    state.value = m.admission === 'active' ? 'authenticated' : 'blocked';
    return id;
  }
  function handle(error: unknown) {
    const e = appError(error);
    message.value = e.message;
    if (['network', 'service-unavailable', 'cancelled'].includes(e.kind)) {
      state.value = 'unavailable';
    } else {
      clear();
      state.value = 'expired';
      if (__MOCK__) void getData().auth.logout();
    }
  }
  function restoreSession() {
    if (restore) return restore;
    if (initialized) return Promise.resolve();
    const id = epoch.value;
    state.value = 'initializing';
    message.value = '';
    const pending = (async () => {
      try {
        const s = await getData().auth.restoreSession();
        if (id !== epoch.value) return;
        if (!s) {
          state.value = 'anonymous';
          initialized = true;
          return;
        }
        await identify(s, id);
        if (id === epoch.value) initialized = true;
      } catch (e) {
        if (id === epoch.value) {
          handle(e);
          initialized = state.value !== 'unavailable';
        }
      }
    })();
    const task = pending.finally(() => {
      if (restore === task) restore = undefined;
    });
    restore = task;
    return task;
  }
  async function login(account: string, password: string) {
    clear();
    state.value = 'anonymous';
    message.value = '';
    const id = epoch.value;
    try {
      const s = await getData().auth.login(account, password);
      if ((await identify(s, id)) !== epoch.value) throw fail('cancelled', '身份已切换');
      if (ready.value) setWecomAutoLoginAllowed(true);
    } catch (e) {
      if (id === epoch.value) {
        state.value = 'anonymous';
        message.value = appError(e).message;
      }
      throw e;
    }
  }
  async function loginWecom(code: string, oauthState: string) {
    const wecom = getData().wecom;
    if (!wecom) throw fail('not-configured', '企业微信登录暂不可用');
    clear();
    state.value = 'anonymous';
    message.value = '';
    const id = epoch.value;
    try {
      const result = await wecom.login(code, oauthState);
      if ((await identify(result.session, id)) !== epoch.value)
        throw fail('cancelled', '身份已切换');
      if (ready.value) setWecomAutoLoginAllowed(true);
      return result.returnPath;
    } catch (e) {
      if (id === epoch.value) message.value = appError(e).message;
      throw e;
    }
  }
  async function logout(options?: { allowWecomAutoLogin?: boolean }) {
    setWecomAutoLoginAllowed(options?.allowWecomAutoLogin === true);
    clear();
    state.value = 'anonymous';
    message.value = '';
    await getData().auth.logout();
  }
  function refresh() {
    if (refreshing) return refreshing;
    if (!session.value) return Promise.reject(fail('unauthenticated', '请重新登录'));
    const id = epoch.value;
    const s = session.value;
    state.value = 'refreshing';
    refreshing = (async () => {
      try {
        const next = await getData().auth.refreshSession(s);
        if (id !== epoch.value) return;
        await identify(next, id);
      } catch (e) {
        if (id === epoch.value) handle(e);
        throw e;
      } finally {
        if (id === epoch.value) refreshing = undefined;
      }
    })();
    return refreshing;
  }
  async function ensureSession() {
    const id = epoch.value;
    if (refreshing) await refreshing;
    if (id !== epoch.value || !session.value) return;
    if (
      session.value.expiresAt <= Date.parse(getData().controls?.now() ?? new Date().toISOString())
    )
      await refresh();
  }
  async function revalidate() {
    if (!session.value) {
      await restoreSession();
      return;
    }
    const id = epoch.value;
    let checked: Session | undefined;
    try {
      await ensureSession();
      if (id !== epoch.value) return;
      checked = session.value;
      if (checked) await identify(checked, id, true);
    } catch (e) {
      if (id === epoch.value && (!checked || session.value === checked)) handle(e);
    }
  }
  function rerender() {
    revision.value++;
  }
  return {
    state,
    member,
    session,
    message,
    epoch,
    revision,
    ready,
    restoreSession,
    login,
    loginWecom,
    logout,
    refresh,
    ensureSession,
    revalidate,
    rerender,
    invalidate() {
      clear();
      state.value = 'anonymous';
    },
  };
});
