// @vitest-environment-options {"url":"https://h5.example.test/"}
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router';
import { createH5Ports } from '../../src/data/h5';
import type { Ports } from '../../src/data/ports';
import LoginPage from '../../src/features/auth/pages/LoginPage.vue';
import PasswordRecoveryPage from '../../src/features/auth/pages/PasswordRecoveryPage.vue';
import { useAuth } from '../../src/features/auth/store';

let ports: Ports;
let router: Router;
let wrapper: VueWrapper;
vi.mock('../../src/data', () => ({ getData: () => ports }));
vi.mock('../../src/app/router', () => ({
  get router() {
    return router;
  },
}));

const phone = ['13', '80000', '0000'].join('');
const code = '0'.repeat(6);
const nextPassword = 'Synthetic1Only';
const recoveryPath = '/api/auth/v1/password-reset';
const sendPath = recoveryPath + '/send-code';
const fetchFixture = vi.fn<typeof fetch>();
const reply = (code: number, data: unknown = null, status = 200) =>
  Response.json({ code, data, message: 'not for display' }, { status });
const field = (name: string, value: string) => wrapper.get(`input[name="${name}"]`).setValue(value);
const click = async (label: string) => {
  await wrapper
    .findAll('button')
    .find((button) => button.text() === label)!
    .trigger('click');
  await flushPromises();
};
const submit = async () => {
  await wrapper.get('form').trigger('submit');
  await flushPromises();
};
const enterRecovery = async () => {
  const link = wrapper.findAll('a').find((link) => link.text() === '忘记密码')!;
  await link.trigger('click');
  await flushPromises();
};
const fillReset = async () => {
  await field('phone', phone);
  await field('code', code);
  await field('newPassword', nextPassword);
  await field('confirmation', nextPassword);
};

beforeEach(async () => {
  fetchFixture.mockReset();
  vi.stubGlobal('fetch', fetchFixture);
  vi.stubGlobal('isSecureContext', true);
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: (_: string, work: () => unknown) => work() },
  });
  let marker = '';
  ports = createH5Ports(() => {}, {
    read: async () => marker,
    write: async (next) => {
      marker = next;
    },
    onChange: () => {},
  });
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'login', component: LoginPage },
      { path: '/password-recovery', name: 'password-recovery', component: PasswordRecoveryPage },
      { path: '/my/activities', component: { template: '<p>回跳到我的活动</p>' } },
      { path: '/privacy', component: { template: '<p>隐私说明</p>' } },
    ],
  });
  await router.push({ name: 'login', query: { returnTo: '/my/activities' } });
  const pinia = createPinia();
  useAuth(pinia).state = 'anonymous';
  wrapper = mount(RouterView, { global: { plugins: [pinia, router] } });
  await flushPromises();
});
afterEach(() => {
  wrapper?.unmount();
  vi.unstubAllGlobals();
});

it('使用匿名同源合同发码和重设，再以新密码正常登录并回跳', async () => {
  let reset = false;
  const paths: string[] = [];
  fetchFixture.mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    paths.push(path);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (path === sendPath || path === recoveryPath) {
      expect(init).toMatchObject({
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
      });
      expect(new Headers(init?.headers).has('Authorization')).toBe(false);
      expect(body.phone === phone).toBe(true);
      if (path === sendPath) {
        expect(Object.keys(body)).toEqual(['phone']);
        return reply(0, { expiresInSeconds: 300 });
      }
      expect(Object.keys(body).sort()).toEqual(['code', 'newPassword', 'phone']);
      expect(body.code === code && body.newPassword === nextPassword).toBe(true);
      reset = true;
      return reply(0);
    }
    if (path.endsWith('/logout')) return reply(0);
    if (path.endsWith('/login')) {
      if (!reset || body.password !== nextPassword) return reply(10004, null, 401);
      return reply(0, { tokenType: 'Bearer', accessToken: crypto.randomUUID(), expiresIn: '15m' });
    }
    if (path.endsWith('/capabilities'))
      return reply(0, {
        account: { canUseApp: true },
        managed: { canViewManagedActivities: false },
      });
    if (path === '/api/app/v1/me')
      return reply(0, {
        userId: 'u',
        username: 'member',
        memberId: 'm',
        memberNo: null,
        realName: null,
        canUseApp: true,
        appAccessReason: null,
      });
    throw new Error('Unexpected fixture path');
  });
  await enterRecovery();
  await field('phone', phone);
  await click('获取验证码');
  expect(wrapper.get('[role="status"]').text()).toContain('若该手机号已绑定可用账号');
  expect(wrapper.get('button[disabled]').text()).toContain('秒后可重发');
  await fillReset();
  await submit();
  expect(wrapper.get('[role="status"]').text()).toContain('密码已重设');
  expect(wrapper.find('input').exists()).toBe(false);
  expect(paths).toEqual([sendPath, recoveryPath]);
  await wrapper.get('a').trigger('click');
  await flushPromises();
  expect(wrapper.get('[role="status"]').text()).toContain('使用新密码登录');
  await field('account', 'member');
  await field('password', nextPassword);
  await submit();
  expect(wrapper.text()).toContain('回跳到我的活动');
});

it.each([
  ['错码', false, String(Number(code) + 1).padStart(6, '0')],
  ['过期', true, code],
] as const)('%s：使用 API 的统一无效码提示', async (_, expired, input) => {
  fetchFixture.mockImplementationOnce(async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    return expired || body.code !== code ? reply(24010, null, 400) : reply(0);
  });
  await enterRecovery();
  await fillReset();
  await field('code', input);
  await submit();
  expect(wrapper.get('[role="alert"]').text()).toContain('验证码错误或已失效');
  expect(fetchFixture).toHaveBeenCalledTimes(1);
});

it.each([
  ['请求限频', 42900, 429, '操作频繁'],
  ['密码未变', 10006, 400, '新密码不能与当前密码相同'],
])('%s：重设失败提示不透出服务原文，也不自动重试', async (_, code, status, message) => {
  fetchFixture.mockResolvedValueOnce(reply(code, null, status));
  await enterRecovery();
  await fillReset();
  await submit();
  expect(wrapper.get('[role="alert"]').text()).toContain(message);
  expect(wrapper.text()).not.toContain('not for display');
  expect(fetchFixture).toHaveBeenCalledTimes(1);
});

it.each([
  [24120, 429, '发送过于频繁'],
  [24121, 429, '今日发送次数已达上限'],
  [24030, 503, '短信服务暂不可用'],
])('发码业务码 %d 显示脱敏提示', async (code, status, message) => {
  fetchFixture.mockResolvedValueOnce(reply(code, null, status));
  await enterRecovery();
  await field('phone', phone);
  await click('获取验证码');
  expect(wrapper.get('[role="alert"]').text()).toContain(message);
  expect(fetchFixture).toHaveBeenCalledTimes(1);
});

it('校验确认密码；重设回执丢失后不重发，提示先尝试登录', async () => {
  await enterRecovery();
  await fillReset();
  await field('confirmation', '');
  await submit();
  expect(wrapper.get('[role="alert"]').text()).toContain('两次新密码不一致');
  expect(fetchFixture).not.toHaveBeenCalled();
  await field('confirmation', nextPassword);
  fetchFixture.mockRejectedValueOnce(new Error('offline'));
  await submit();
  expect(wrapper.get('[role="alert"]').text()).toContain('请先返回登录尝试新密码');
  expect(fetchFixture).toHaveBeenCalledTimes(1);
});

it('企业微信中回执未知时返回密码登录，不自动授权且仍可手动授权', async () => {
  const authorize = vi
    .spyOn(ports.wecom!, 'authorizeLogin')
    .mockRejectedValue(new Error('fixture'));
  const userAgent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('wxwork');
  try {
    await router.push({ name: 'password-recovery', query: { returnTo: '/my/activities' } });
    await flushPromises();
    await fillReset();
    fetchFixture.mockRejectedValueOnce(new Error('offline'));
    await submit();
    expect(wrapper.get('[role="alert"]').text()).toContain('请先返回登录尝试新密码');
    await wrapper.get('a').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query.returnTo).toBe('/my/activities');
    expect(authorize).not.toHaveBeenCalled();
    expect(wrapper.get('form').isVisible()).toBe(true);
    expect(wrapper.get('[role="status"]').text()).toContain('未能确认是否已重设');
    expect(wrapper.text()).not.toContain('请使用新密码登录');
    await click('企业微信登录');
    expect(authorize).toHaveBeenCalledExactlyOnceWith('/my/activities');
    authorize.mockClear();
    await router.push('/privacy');
    await router.push({ name: 'login', query: { returnTo: '/my/activities' } });
    await flushPromises();
    expect(authorize).toHaveBeenCalledExactlyOnceWith('/my/activities');
  } finally {
    userAgent.mockRestore();
    sessionStorage.removeItem('srvf:wecom:skip-auto-login');
  }
});
