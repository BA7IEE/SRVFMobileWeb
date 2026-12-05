import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { showConfirmDialog } from 'vant';
import type { PunchState } from '../../src/data/models';
import AttendancePage from '../../src/features/attendance/pages/AttendancePage.vue';
import { CameraAdapter } from '../../src/platform/camera';
import ScannerPanel from '../../src/shared/components/ScannerPanel.vue';
import { fail } from '../../src/shared/errors';

const allowedAt = '2026-12-05T14:13:01.520Z';
const early: PunchState = {
  present: true,
  hasHistory: true,
  next: 'check_out',
  checkOutAllowedAt: allowedAt,
  serverTime: '2026-12-05T14:13:00.520Z',
};
const ready = { ...early, serverTime: allowedAt };
const getMyState = vi.fn<() => Promise<PunchState>>();
const submitPunch = vi.fn();
let wrapper: VueWrapper | undefined;

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { activityId: 'activity-test', sessionId: 'session-test' } }),
}));
vi.mock('vant', async (original) => ({
  ...(await original<typeof import('vant')>()),
  showConfirmDialog: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../src/data', () => ({
  getData: () => ({
    activities: {
      getDetail: async () => ({
        title: '合成活动',
        sessions: [{ id: 'session-test', name: '合成场次', locationRequired: false }],
      }),
    },
    attendance: { getMyState, submitPunch },
  }),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.mocked(showConfirmDialog).mockClear();
  getMyState.mockReset().mockResolvedValue(early);
  submitPunch.mockReset();
});
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
});

async function openAttendance() {
  wrapper = mount(AttendancePage, { global: { stubs: { RouterLink: true } } });
  await flushPromises();
  return wrapper;
}

function readAgain(page: VueWrapper, label = '重新读取考勤状态') {
  return page
    .findAll('button')
    .find((button) => button.text() === label)!
    .trigger('click');
}

describe('本人签退门禁', () => {
  it('未到时间不启动相机、不弹确认、不发送打卡；到点必须等服务端读回才可签退', async () => {
    const camera = vi.spyOn(CameraAdapter.prototype, 'start');
    const page = await openAttendance();
    const scanner = () => page.getComponent(ScannerPanel);
    expect(page.text()).toContain('已签到。最早签退时间（北京时间）');
    expect(page.text()).toContain('22:13:02');
    expect(scanner().props('disabled')).toBe(true);
    expect(scanner().get('input[type=file]').attributes('disabled')).toBeDefined();
    await scanner().get('.scan-primary').trigger('click');
    scanner().vm.$emit('recognized', 'stale-qr');
    await vi.advanceTimersByTimeAsync(999);
    expect(getMyState).toHaveBeenCalledTimes(1);
    expect(camera).not.toHaveBeenCalled();
    expect(showConfirmDialog).not.toHaveBeenCalled();
    expect(submitPunch).not.toHaveBeenCalled();

    let resolveState!: (state: PunchState) => void;
    getMyState.mockReturnValueOnce(new Promise((resolve) => (resolveState = resolve)));
    const staleScanner = scanner();
    await vi.advanceTimersByTimeAsync(1);
    expect(getMyState).toHaveBeenCalledTimes(2);
    expect(page.findComponent(ScannerPanel).exists()).toBe(false);
    staleScanner.vm.$emit('recognized', 'stale-qr');
    expect(showConfirmDialog).not.toHaveBeenCalled();
    expect(submitPunch).not.toHaveBeenCalled();

    resolveState(ready);
    await flushPromises();
    expect(scanner().props('disabled')).toBe(false);
    expect(scanner().props('label')).toBe('扫描场次签退码');
    submitPunch.mockResolvedValueOnce({
      id: 'event-test',
      action: 'check_out',
      at: allowedAt,
      message: '已记录',
    });
    getMyState.mockResolvedValueOnce({
      ...ready,
      present: false,
      hasHistory: null,
      next: 'check_in',
      checkOutAllowedAt: null,
    });
    scanner().vm.$emit('recognized', 'checkout-qr');
    await flushPromises();
    expect(showConfirmDialog).toHaveBeenCalledTimes(1);
    expect(submitPunch).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ action: 'check_out', credential: 'checkout-qr' }),
    );
    expect(page.text()).toContain('签退已记录');
    expect(page.get('router-link-stub').attributes('to')).toBe('/my/participation');
  });

  it('不从不在场推断历史；服务端确认有本场历史后才显示参与记录入口', async () => {
    const offsite: PunchState = {
      ...ready,
      present: false,
      hasHistory: null,
      next: 'check_in',
      checkOutAllowedAt: null,
    };
    getMyState.mockResolvedValueOnce(offsite);
    const page = await openAttendance();
    expect(page.find('router-link-stub').exists()).toBe(false);

    getMyState.mockResolvedValueOnce({ ...offsite, hasHistory: true });
    await readAgain(page);
    await flushPromises();
    expect(page.get('router-link-stub').attributes('to')).toBe('/my/participation');
  });

  it('到点仍未获允许时不轮询，手动重读可恢复扫码', async () => {
    const page = await openAttendance();
    await vi.advanceTimersByTimeAsync(5000);
    expect(getMyState).toHaveBeenCalledTimes(2);
    expect(page.getComponent(ScannerPanel).props('disabled')).toBe(true);
    getMyState.mockResolvedValueOnce(ready);
    await readAgain(page);
    await flushPromises();
    expect(getMyState).toHaveBeenCalledTimes(3);
    expect(page.getComponent(ScannerPanel).props('disabled')).toBe(false);
    expect(submitPunch).not.toHaveBeenCalled();
  });

  it('到点重读失败不开放扫码；补读成功后未知提交仍不可重扫', async () => {
    const page = await openAttendance();
    getMyState.mockRejectedValueOnce(fail('service-unavailable', '考勤状态暂不可读'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(page.get('[role=alert]').text()).toContain('考勤状态暂不可读');
    expect(page.findComponent(ScannerPanel).exists()).toBe(false);
    expect(submitPunch).not.toHaveBeenCalled();

    getMyState.mockResolvedValue(ready);
    await readAgain(page, '重新读取');
    await flushPromises();
    submitPunch.mockRejectedValueOnce(fail('result-unknown', '结果尚未确认'));
    page.getComponent(ScannerPanel).vm.$emit('recognized', 'checkout-qr');
    await flushPromises();
    expect(page.text()).toContain('勿重复扫码');
    expect(page.text()).not.toContain('签退已记录');
    await readAgain(page);
    await flushPromises();
    const scanner = page.getComponent(ScannerPanel);
    expect(scanner.props('disabled')).toBe(true);
    scanner.vm.$emit('recognized', 'checkout-qr');
    await flushPromises();
    expect(showConfirmDialog).toHaveBeenCalledTimes(1);
    expect(submitPunch).toHaveBeenCalledTimes(1);
  });
});
