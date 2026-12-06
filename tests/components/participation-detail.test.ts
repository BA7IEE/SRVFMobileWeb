import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import ParticipationPage from '../../src/features/participation/pages/ParticipationPage.vue';
import type { ParticipationRecord } from '../../src/data/models';
import { fail } from '../../src/shared/errors';
const context = vi.hoisted(() => ({
  getRecordDetail: vi.fn(),
  readRetiredRecords: vi.fn(),
}));
const record = (id: string): ParticipationRecord => ({
  id,
  title: '演示活动 ' + id,
  session: '上午场',
  status: 'pending',
  hours: null,
  points: null,
  historical: false,
});
vi.mock('../../src/data', () => ({
  getData: () => ({
    memberHome: { listAttendanceRecords: context.readRetiredRecords },
    participation: {
      getSummary: async () => ({ hours: null, points: null, source: 'mock' }),
      listRecords: async () => [record('a'), record('b')],
      getRecordDetail: context.getRecordDetail,
    },
  }),
}));
beforeEach(() => {
  context.getRecordDetail.mockReset();
  context.readRetiredRecords.mockReset();
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());
it('记录说明读取失败可显式重试，不吞错误或显示成空记录', async () => {
  context.getRecordDetail
    .mockRejectedValueOnce(fail('network', '演示读取失败'))
    .mockResolvedValueOnce(record('a'));
  const w = mount(ParticipationPage);
  await flushPromises();
  await w
    .findAll('button')
    .find((x) => x.text() === '查看详情')!
    .trigger('click');
  await flushPromises();
  expect(w.get('#participation-detail [role="alert"]').text()).toContain('演示读取失败');
  await w.get('#participation-detail .van-button').trigger('click');
  await flushPromises();
  expect(w.get('#participation-detail').text()).toContain('没有结果不表示零小时');
  expect(context.getRecordDetail).toHaveBeenCalledTimes(2);
  w.unmount();
});
it('快速查看下一条、关闭或离页后，晚到的旧说明不覆盖当前记录', async () => {
  let resolveFirst!: (value: ParticipationRecord) => void;
  context.getRecordDetail
    .mockImplementationOnce(
      () =>
        new Promise<ParticipationRecord>((resolve) => {
          resolveFirst = resolve;
        }),
    )
    .mockResolvedValueOnce({ ...record('b'), status: 'recognized' });
  const w = mount(ParticipationPage);
  await flushPromises();
  const buttons = w.findAll('button').filter((x) => x.text() === '查看详情');
  await buttons[0]!.trigger('click');
  await buttons[1]!.trigger('click');
  await flushPromises();
  resolveFirst(record('a'));
  await flushPromises();
  expect(w.get('#participation-detail').text()).toContain('演示活动 b');
  expect(w.get('#participation-detail').text()).toContain('当前为演示认定结果');
  await w.get('#participation-detail .record-close').trigger('click');
  expect(w.find('#participation-detail').exists()).toBe(false);
  w.unmount();
});

it('显示本人参与账本且不再读取退役的考勤单', async () => {
  context.readRetiredRecords.mockResolvedValue({ items: [], page: 1, hasMore: false });
  const w = mount(ParticipationPage);
  await flushPromises();
  expect(w.text()).toContain('正式认定汇总');
  expect(w.text()).toContain('演示活动 a');
  expect(context.readRetiredRecords).not.toHaveBeenCalled();
  expect(w.text()).not.toContain('审核通过的考勤记录');
  w.unmount();
});

it('工时详情显示同一笔入账的签到、签退与实际出勤间隔', async () => {
  context.getRecordDetail.mockResolvedValue({
    ...record('a'),
    status: 'recognized',
    source: 'official-ledger',
    entryTypeCode: 'service_credit',
    hours: '0.52',
    attendanceSegments: [
      {
        checkInAt: '2026-12-05T05:09:38.419Z',
        checkOutAt: '2026-12-05T05:40:40.167Z',
        closeKind: 'check_out',
      },
    ],
  });
  const w = mount(ParticipationPage);
  await flushPromises();
  await w
    .findAll('button')
    .find((button) => button.text() === '查看详情')!
    .trigger('click');
  await flushPromises();
  const detail = w.get('#participation-detail').text();
  expect(detail).toContain('签到时间');
  expect(detail).toContain('13:09:38');
  expect(detail).toContain('签退时间');
  expect(detail).toContain('13:40:40');
  expect(detail).toContain('31 分 1 秒');
  expect(detail).toContain('0.52 小时');
  w.unmount();
});
