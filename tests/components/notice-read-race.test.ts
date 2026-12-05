import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter, RouterView, useRoute } from 'vue-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { NoticeDetail } from '../../src/data/models';
import NoticesPage from '../../src/features/notices/pages/NoticesPage.vue';

const mocks = vi.hoisted(() => ({
  auth: { epoch: 0, session: {} },
  getNotice: vi.fn(),
  listNotices: vi.fn(),
  markNoticeRead: vi.fn(),
}));
vi.mock('../../src/data', () => ({ getData: () => ({ memberHome: mocks }) }));
vi.mock('../../src/features/auth/store', () => ({ useAuth: () => mocks.auth }));

const firstNotice = notice('notice-a', '通知 A');
const secondNotice = notice('notice-b', '通知 B');
const basePath = '/my/notices';
let wrapper: VueWrapper | undefined;

function notice(id: string, title: string): NoticeDetail {
  return {
    id,
    title,
    body: '合成正文',
    kind: '通知',
    pinned: false,
    read: false,
    publishedAt: null,
  };
}

function deferred<T>() {
  let resolve!: (result: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

async function openPage() {
  const view = defineComponent({
    setup() {
      const route = useRoute();
      return () => h(NoticesPage, { key: route.fullPath });
    },
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/my/notices/:noticeId?', component: view }],
  });
  const go = async (id?: string) => {
    await router.push(id ? basePath + '/' + id : basePath);
    await flushPromises();
  };
  await go(firstNotice.id);
  const page = mount(RouterView, { global: { plugins: [router] } });
  wrapper = page;
  await flushPromises();
  return { page, go };
}

async function mark(page: VueWrapper) {
  const button = page.findAll('button').find((item) => item.text() === '标为已读');
  expect(button).toBeDefined();
  await button!.trigger('click');
}

beforeEach(() => {
  mocks.auth.epoch++;
  mocks.auth.session = {};
  mocks.markNoticeRead.mockReset();
  mocks.getNotice.mockReset().mockImplementation(async (id: string) => ({
    ...(id === firstNotice.id ? firstNotice : secondNotice),
  }));
  mocks.listNotices.mockReset().mockResolvedValue({
    items: [{ ...firstNotice }, { ...secondNotice }],
    page: 1,
    hasMore: false,
  });
});
afterEach(() => wrapper?.unmount());

it('无筛选入口的通知空态不提示调整筛选', async () => {
  mocks.listNotices.mockResolvedValue({ items: [], page: 1, hasMore: false });
  const { page, go } = await openPage();
  await go();
  expect(page.get('h2').text()).toBe('暂无通知');
  expect(page.text()).not.toContain('调整筛选');
});

it('标记 A 后切换到 B 再返回 A，写入回执更新重新打开的详情和列表', async () => {
  const write = deferred<void>();
  mocks.markNoticeRead.mockReturnValue(write.promise);
  const { page, go } = await openPage();
  await mark(page);
  await go(secondNotice.id);
  expect(page.get('h2').text()).toBe(secondNotice.title);
  mocks.auth.session = {};
  await go(firstNotice.id);
  expect(page.get('h2').text()).toBe(firstNotice.title);
  await page.get('button.van-button--loading').trigger('click');
  write.resolve();
  await flushPromises();
  expect(page.get('[role="status"]').text()).toBe('已读');
  await go();
  expect(page.findAll('.notice-row').map((row) => row.get('.notice-meta').text())).toEqual([
    '已读',
    '未读',
  ]);
  expect(mocks.markNoticeRead.mock.calls).toEqual([[firstNotice.id]]);
  mocks.auth.epoch++;
  mocks.auth.session = {};
  await go(firstNotice.id);
  expect(page.get('button.van-button').text()).toBe('标为已读');
});

it('写入在 B 打开时完成，B 保持未读，晚到的 A 读取也不能恢复未读', async () => {
  const write = deferred<void>();
  const lateRead = deferred<NoticeDetail>();
  mocks.markNoticeRead.mockReturnValue(write.promise);
  const { page, go } = await openPage();
  await mark(page);
  await go(secondNotice.id);
  write.resolve();
  await flushPromises();
  expect(page.get('h2').text()).toBe(secondNotice.title);
  expect(page.findAll('button').map((button) => button.text())).toContain('标为已读');

  mocks.getNotice.mockReturnValueOnce(lateRead.promise);
  await go(firstNotice.id);
  lateRead.resolve({ ...firstNotice });
  await flushPromises();
  expect(page.get('h2').text()).toBe(firstNotice.title);
  expect(page.get('[role="status"]').text()).toBe('已读');
  expect(mocks.markNoticeRead.mock.calls).toEqual([[firstNotice.id]]);
});
