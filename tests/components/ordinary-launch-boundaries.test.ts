import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { showConfirmDialog } from 'vant';
import RegisterPage from '../../src/features/registrations/pages/RegisterPage.vue';
import ActivityDetailPage from '../../src/features/activities/pages/ActivityDetailPage.vue';
import MyActivitiesPage from '../../src/features/registrations/pages/MyActivitiesPage.vue';
import OrdinaryActivityPage from '../../src/features/managed/pages/OrdinaryActivityPage.vue';
import { connectMember } from '../../src/data/h5/member';
import { createUnconfiguredPorts } from '../../src/data/unconfigured';
import {
  DeliveryError,
  FakeTransport,
  type WireRequest,
  type WireResponse,
} from '../../src/data/wire/core';
import { ordinaryActivities } from '../../src/data/wire/ordinary-activity';
import { createWire } from '../../src/data/wire/operations';
import { cleanupSession } from '../../src/shared/storage';
import { fail } from '../../src/shared/errors';
import fixture from '../fixtures/activity-detail.v1.json';

const activity = fixture.data.id;
const registration = 'synthetic-registration';
const title = '合成普通活动';
const startAt = '2099-05-01T01:00:00Z';
const endAt = '2099-05-01T04:00:00Z';
let ports: ReturnType<typeof createUnconfiguredPorts>;
let wrapper: VueWrapper;
type Reply = ConstructorParameters<typeof FakeTransport>[0][number];

vi.mock('../../src/data', () => ({ getData: () => ports }));
vi.mock('../../src/features/auth/store', () => ({
  useAuth: () => ({ ready: true, member: { id: 'synthetic-member' } }),
}));
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { activityId: activity } }),
  onBeforeRouteLeave: vi.fn(),
}));
vi.mock('vant', async (original) => ({
  ...(await original<typeof import('vant')>()),
  showConfirmDialog: vi.fn(),
}));

beforeEach(() => {
  ports = createUnconfiguredPorts();
  vi.mocked(showConfirmDialog).mockReset().mockResolvedValue('confirm');
});
afterEach(() => {
  wrapper?.unmount();
  cleanupSession();
});
const ok = (data: unknown): WireResponse => ({
  status: 200,
  contentType: 'application/json',
  body: { code: 0, message: 'ok', data },
});
const rejection = (code: number, message: string): WireResponse => ({
  status: 409,
  contentType: 'application/json',
  body: { code, message, data: null },
});
const projectionUnavailable = { ...rejection(50300, '服务暂不可用'), status: 503 };
const page = (items: unknown[]) => ok({ items, page: 1, pageSize: 20, total: items.length });
const ownRow = {
  id: registration,
  activityId: activity,
  activityTitle: title,
  statusCode: 'pending',
  waitlistPosition: null,
  registeredAt: startAt,
  cancelledAt: null,
  activityStartAt: startAt,
  activityEndAt: endAt,
};
const submitted = ok({
  registrationId: registration,
  registrationRevisionId: 'synthetic-revision',
  revision: 1,
  submittedAt: startAt,
});
const noteField = {
  fieldCode: 'note',
  typeCode: 'short_text',
  label: '合成备注',
  required: true,
  minValue: null,
  maxValue: null,
  minLength: null,
  maxLength: null,
  maxSelections: null,
  options: null,
};
function memberReads(
  open = true,
  rows: unknown[] = [],
  version: number | null = null,
  definition?: { fieldCode: string; sessionId: string },
): [WireResponse, WireResponse, WireResponse, WireResponse] {
  const session = fixture.data.sessions.find((s) => s.code === 'none')!;
  const detail = ok({
    ...fixture.data,
    title,
    startAt,
    endAt,
    publicRegistrationOpen: open,
    registrationMode: 'open_apply',
    formVersion: version,
    registrationForm:
      version === null
        ? null
        : {
            version,
            fields: [{ ...noteField, fieldCode: definition?.fieldCode ?? noteField.fieldCode }],
          },
    sessions: [{ ...session, id: definition?.sessionId ?? session.id, startAt, endAt }],
  });
  return [detail, detail, ok({ required: true, eligible: true }), page(rows)];
}
async function openRegistration(replies: Reply[]) {
  const transport = new FakeTransport(replies);
  connectMember(
    ports,
    createWire(transport, () => 'synthetic'),
  );
  await mountRegistration();
  return transport;
}
async function mountRegistration() {
  wrapper = mount(RegisterPage, {
    global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
  });
  await flushPromises();
  await wrapper.get('fieldset input[type=checkbox]').setValue(true);
}
function findButton(label: string) {
  return wrapper.findAll('button').find((b) => b.text() === label);
}
async function submit() {
  await wrapper.get('form').trigger('submit');
  await flushPromises();
}
function writes(t: FakeTransport) {
  return t.requests.filter((r) => r.method !== 'GET');
}
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
it('本人账本按活动关联标题，查看详情以正式分录的场次 ID 取名', async () => {
  const session = fixture.data.sessions[1]!;
  const entry = {
    entryKey: 'ledger/volunteer/entry',
    activityId: activity,
    sessionId: session.id,
    entryTypeCode: 'service_credit',
    ledgerDate: '2026-12-05',
    serviceHoursDelta: 0.52,
    recognizedPointsDelta: 0,
    creditedPointsDelta: 0,
    cappedOutPointsDelta: 0,
  };
  const t = new FakeTransport([
    page([entry]),
    page([
      {
        activityId: activity,
        title,
        activityTypeCode: fixture.data.activityTypeCode,
        statusCode: 'published',
        startAt,
        endAt,
        location: '集合点',
        myRegistrationId: registration,
        myRegistrationStatusCode: 'pass',
        myRegisteredAt: startAt,
      },
    ]),
    page([
      {
        ...entry,
        attendanceSegments: [
          {
            checkInAt: '2026-12-05T05:09:38.419Z',
            checkOutAt: '2026-12-05T05:40:40.167Z',
            closeKind: 'check_out',
          },
        ],
      },
    ]),
    ok(fixture.data),
  ]);
  connectMember(
    ports,
    createWire(t, () => 'synthetic'),
  );
  const records = await ports.participation.listRecords();
  expect(records).toMatchObject([
    {
      title,
      activityId: activity,
      ledgerDate: '2026-12-05',
      hours: '0.52',
      entryTypeCode: 'service_credit',
    },
  ]);
  const selected = await ports.participation.getRecordDetail(entry.entryKey, activity);
  expect(selected).toMatchObject({
    session: session.name,
    activityDetailsAvailable: true,
    hours: '0.52',
  });
  expect(selected.attendanceSegments).toEqual([
    {
      checkInAt: '2026-12-05T05:09:38.419Z',
      checkOutAt: '2026-12-05T05:40:40.167Z',
      closeKind: 'check_out',
    },
  ]);
  expect(t.requests[2]?.path).toContain('activityId=' + activity);
  expect(t.requests[2]?.path).toContain('entryKey=' + encodeURIComponent(entry.entryKey));
  expect(t.requests.every((request) => request.method === 'GET')).toBe(true);
});

describe('我的活动逐场读回', () => {
  it.each([true, false])('详情取消，展开及收起跳过该报名，另有有效记录：%s', async (hasOther) => {
    const start = new Date(Date.now() + 60000).toISOString();
    const end = new Date(Date.now() + 7200000).toISOString();
    const t = new FakeTransport([
      page(
        [
          {
            activityId: activity,
            title,
            activityTypeCode: fixture.data.activityTypeCode,
            statusCode: 'published',
            startAt: start,
            endAt: end,
            location: '集合点',
            myRegistrationId: registration,
            myRegistrationStatusCode: 'pending',
            myRegisteredAt: start,
          },
          {
            activityId: 'second-activity',
            title: '另一项活动',
            activityTypeCode: fixture.data.activityTypeCode,
            statusCode: 'published',
            startAt: end,
            endAt: new Date(Date.parse(end) + 60000).toISOString(),
            location: '集合点',
            myRegistrationId: 'second-registration',
            myRegistrationStatusCode: 'pass',
            myRegisteredAt: start,
          },
        ].slice(0, hasOther ? 2 : 1),
      ),
      ok({ ...ownRow, statusCode: 'cancelled', sessionResults: [] }),
    ]);
    connectMember(
      ports,
      createWire(t, () => 'synthetic'),
    );
    wrapper = mount(MyActivitiesPage, {
      global: {
        stubs: {
          RouterLink: { props: ['to'], template: '<a><slot /></a>' },
          ActivityFeedbackPanel: true,
        },
      },
    });
    await flushPromises();
    expect(wrapper.get('.next-duty .duty-title').text()).toBe(title);
    for (const action of ['展开场次结果', '收起场次结果']) {
      await findButton(action)!.trigger('click');
      await flushPromises();
      if (hasOther) expect(wrapper.get('.next-duty .duty-title').text()).toBe('另一项活动');
      else expect(wrapper.find('.next-duty').exists()).toBe(false);
      expect(t.requests).toHaveLength(2);
    }
  });
  it.each([10, 60])('开场前 %i 分钟可查询本人考勤状态，不推断窗口', async (minutes) => {
    const start = new Date(Date.now() + minutes * 60000).toISOString();
    const end = new Date(Date.now() + 7200000).toISOString();
    const session = { ...fixture.data.sessions[0]!, startAt: start, endAt: end };
    const t = new FakeTransport([
      page([
        {
          activityId: activity,
          title,
          activityTypeCode: fixture.data.activityTypeCode,
          statusCode: 'published',
          startAt: start,
          endAt: end,
          location: '集合点',
          myRegistrationId: registration,
          myRegistrationStatusCode: 'pending',
          myRegisteredAt: start,
        },
        {
          activityId: 'second-activity',
          title: '另一项活动',
          activityTypeCode: fixture.data.activityTypeCode,
          statusCode: 'published',
          startAt: end,
          endAt: new Date(Date.parse(end) + 60000).toISOString(),
          location: '集合点',
          myRegistrationId: 'second-registration',
          myRegistrationStatusCode: 'pass',
          myRegisteredAt: start,
        },
      ]),
      ok({
        ...ownRow,
        statusCode: 'pass',
        sessionResults: [
          { sessionId: session.id, statusCode: 'allocated' },
          { sessionId: 'unresolved-private-key', statusCode: 'allocated' },
        ],
      }),
      projectionUnavailable,
      ok({
        ...ownRow,
        statusCode: 'pass',
        sessionResults: [
          { sessionId: session.id, statusCode: 'allocated' },
          { sessionId: 'unresolved-private-key', statusCode: 'allocated' },
        ],
      }),
      ok({ ...fixture.data, startAt: start, endAt: end, sessions: [session] }),
      ok({
        ...ownRow,
        id: 'second-registration',
        activityId: 'second-activity',
        statusCode: 'pass',
      }),
    ]);
    connectMember(
      ports,
      createWire(t, () => 'synthetic'),
    );
    wrapper = mount(MyActivitiesPage, {
      global: {
        stubs: {
          RouterLink: { props: ['to'], template: '<a><slot /></a>' },
          ActivityFeedbackPanel: true,
        },
      },
    });
    await flushPromises();
    expect(wrapper.text()).not.toContain('查看本场考勤状态');
    await findButton('展开场次结果')!.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('a').filter((a) => a.text() === '查看本场考勤状态')).toHaveLength(2);
    expect(wrapper.text()).toContain('场次资料读取失败');
    expect(wrapper.text()).not.toContain('场次名称未提供');
    await findButton('重新读取场次资料')!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('场次资料读取失败');
    expect(wrapper.text()).toContain('场次名称未提供');
    expect(wrapper.text()).not.toContain('unresolved-private-key');
    await findButton(minutes === 10 ? '收起场次结果' : '展开场次结果')!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('报名已通过');
    expect(wrapper.text()).not.toContain('待审核');
    expect(wrapper.findAll('.result-session')).toHaveLength(0);
    expect(t.requests).toHaveLength(minutes === 10 ? 5 : 6);
  });
  it('按需查询结束活动的本人报名，只显示返回的场次及其三态', async () => {
    const [morning, afternoon, evening, other] = ['morning', 'afternoon', 'evening', 'other'].map(
      (id) => ({ ...fixture.data.sessions[0]!, id, name: `合成场次 ${id}` }),
    );
    const t = new FakeTransport([
      page([
        {
          activityId: activity,
          title,
          activityTypeCode: fixture.data.activityTypeCode,
          statusCode: 'completed',
          startAt,
          endAt,
          location: '合成地点',
          myRegistrationId: registration,
          myRegistrationStatusCode: 'pass',
          myRegisteredAt: startAt,
        },
      ]),
      ok({
        ...ownRow,
        statusCode: 'pass',
        sessionResults: [
          { sessionId: morning!.id, statusCode: 'allocated' },
          { sessionId: afternoon!.id, statusCode: 'waitlisted' },
          { sessionId: evening!.id, statusCode: 'unallocated' },
        ],
      }),
      ok({ ...fixture.data, sessions: [morning, afternoon, evening, other] }),
    ]);
    connectMember(
      ports,
      createWire(t, () => 'synthetic'),
    );
    wrapper = mount(MyActivitiesPage, {
      global: {
        stubs: { RouterLink: { template: '<a><slot /></a>' }, ActivityFeedbackPanel: true },
      },
    });
    await flushPromises();
    expect(t.requests.map((r) => r.path)).toEqual(['/api/app/v1/my/activities?page=1&pageSize=20']);
    expect(wrapper.findAll('.result-session')).toHaveLength(0);
    await findButton('展开场次结果')!.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.result-session').map((row) => row.text())).toEqual([
      '合成场次 morning已录取',
      '合成场次 afternoon候补中',
      '合成场次 evening未分配',
    ]);
    expect(t.requests.slice(1).map((r) => [r.method, r.path])).toEqual([
      ['GET', `/api/app/v1/my/registrations/${registration}`],
      ['GET', `/api/app/v1/activities/${activity}`],
    ]);
    await findButton('收起场次结果')!.trigger('click');
    expect(wrapper.findAll('.result-session')).toHaveLength(0);
  });
});
describe('普通活动报名页', () => {
  it.each([
    ['活动详情', ActivityDetailPage],
    ['报名页', RegisterPage],
  ])('%s逐场详情 503 时仍展示本人报名头', async (_, pageComponent) => {
    const [activityDetail, form, insurance, list] = memberReads(true, [ownRow]);
    const reads =
      pageComponent === ActivityDetailPage
        ? [activityDetail, list, insurance]
        : [activityDetail, form, insurance, list];
    const transport = new FakeTransport([...reads, projectionUnavailable]);
    connectMember(
      ports,
      createWire(transport, () => 'synthetic'),
    );
    wrapper = mount(pageComponent, {
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    });
    await flushPromises();
    expect(wrapper.text()).toContain(title);
    expect(wrapper.text()).toContain('待审核');
    expect(wrapper.text()).toContain('暂时无法读取逐场次分配结果');
    expect(wrapper.text()).not.toContain('暂无逐场次分配结果');
    expect(wrapper.findAll('.result-session')).toHaveLength(0);
    expect(wrapper.find('form').exists()).toBe(false);
    expect(writes(transport)).toHaveLength(0);
  });

  it('逐场请求期间切换身份时，不返回旧身份的报名头', async () => {
    let sameIdentity = true;
    const t = new FakeTransport([
      page([ownRow]),
      async () => {
        sameIdentity = false;
        return projectionUnavailable;
      },
    ]);
    connectMember(
      ports,
      createWire(t, () => 'synthetic'),
      () => () => {
        if (!sameIdentity) throw fail('cancelled', '身份已切换');
      },
    );
    await expect(ports.registrations.getResult(activity)).rejects.toHaveProperty(
      'kind',
      'cancelled',
    );
    expect(t.requests).toHaveLength(2);
  });

  it('报名写回执未知时，仅凭本人列表恢复原报名，即使逐场详情 503', async () => {
    const t = await openRegistration([
      ...memberReads(),
      new DeliveryError('unknown'),
      page([ownRow]),
      projectionUnavailable,
    ]);
    await submit();
    const afterWrite = t.requests.length;
    await findButton('查询原报名结果')!.trigger('click');
    await flushPromises();
    expect(t.requests.slice(afterWrite).map(({ method, path }) => [method, path])).toEqual([
      ['GET', '/api/app/v1/my/registrations?page=1&pageSize=20'],
      ['GET', `/api/app/v1/my/registrations/${registration}`],
    ]);
    expect(writes(t).map(({ method }) => method)).toEqual(['POST']);
    expect(wrapper.text()).toContain('待审核');
    expect(wrapper.text()).toContain('暂时无法读取逐场次分配结果');
    expect(wrapper.text()).not.toContain('查询原报名结果');
    expect(wrapper.find('form').exists()).toBe(false);
  });

  it('公开报名关闭时，提交事件也不能触发确认或写入', async () => {
    const t = await openRegistration(memberReads(false));
    await submit();
    expect({
      disabled: wrapper.get('button[type=submit]').element.hasAttribute('disabled'),
      confirmations: vi.mocked(showConfirmDialog).mock.calls.length,
      writes: writes(t).length,
    }).toEqual({ disabled: true, confirmations: 0, writes: 0 });
  });

  it('确认等待和写入等待期间再次提交，总共只有一次确认和一次报名', async () => {
    const confirm = pending<'confirm'>();
    const receipt = pending<WireResponse>();
    vi.mocked(showConfirmDialog).mockReturnValueOnce(confirm.promise);
    const t = await openRegistration([
      ...memberReads(),
      () => receipt.promise,
      page([ownRow]),
      ok(ownRow),
    ]);
    await submit();
    await submit();
    const beforeConfirm = writes(t).length;
    confirm.resolve('confirm');
    await flushPromises();
    await submit();
    const whileWriting = writes(t).length;
    receipt.resolve(submitted);
    await flushPromises();
    expect({
      beforeConfirm,
      whileWriting,
      total: writes(t).length,
      confirmations: vi.mocked(showConfirmDialog).mock.calls.length,
      result: wrapper.text().includes('待审核'),
      form: wrapper.find('form').exists(),
    }).toEqual({
      beforeConfirm: 0,
      whileWriting: 1,
      total: 1,
      confirmations: 1,
      result: true,
      form: false,
    });
  });

  it('已有有效报名被拒后，恢复页面读回原报名并收起表单', async () => {
    const t = await openRegistration([
      ...memberReads(),
      rejection(21002, '同一活动同一队员已有有效报名'),
      ...memberReads(true, [ownRow]),
      ok(ownRow),
    ]);
    await submit();
    const shownError = wrapper.get('[role=alert]').text();
    const afterRejection = t.requests.length;
    window.dispatchEvent(new Event('srvf:resume'));
    await flushPromises();
    expect({
      hasError: Boolean(shownError),
      readOnly: t.requests.slice(afterRejection).map((r) => r.method),
      writes: writes(t).length,
      oldResult: wrapper.text().includes('待审核'),
      form: wrapper.find('form').exists(),
    }).toEqual({
      hasError: true,
      readOnly: ['GET', 'GET', 'GET', 'GET', 'GET'],
      writes: 1,
      oldResult: true,
      form: false,
    });
  });

  it('名额已满时保留场次，无自动重发，手动重试沿用原报名意图', async () => {
    const t = await openRegistration([
      ...memberReads(),
      rejection(21032, '活动名额已满'),
      submitted,
      page([ownRow]),
      ok(ownRow),
    ]);
    await submit();
    const afterRejection = {
      error: Boolean(wrapper.get('[role=alert]').text()),
      selected: wrapper.get<HTMLInputElement>('fieldset input').element.checked,
      writes: writes(t).length,
      falseSuccess: wrapper.text().includes('报名与场次结果'),
    };
    await submit();
    const commands = writes(t);
    expect({
      afterRejection,
      methods: commands.map((r) => r.method),
      sameBody:
        commands.length === 2 &&
        JSON.stringify(commands[0]!.body) === JSON.stringify(commands[1]!.body),
      result: wrapper.text().includes('待审核'),
    }).toEqual({
      afterRejection: { error: true, selected: true, writes: 1, falseSuccess: false },
      methods: ['POST', 'POST'],
      sameBody: true,
      result: true,
    });
  });

  it('报名表版本失效后，可从当前表单刷新定义并以新版本提交', async () => {
    const outdated = rejection(21036, '报名表版本不匹配或已失效');
    const replies: Reply[] = [...memberReads(true, [], 1), outdated];
    const t = await openRegistration(replies);
    await wrapper.get('#q-note').setValue('合成输入');
    await submit();
    const refresh = findButton('刷新定义并核对');
    const alert = wrapper.get('[role=alert]').text();
    if (refresh) {
      replies.push(...memberReads(true, [], 2), submitted, page([ownRow]), ok(ownRow));
      await click('刷新定义并核对');
    } else {
      replies.push(outdated);
    }
    await submit();
    const versions = writes(t).map((r) => (r.body as { formVersion: number }).formVersion);
    expect({ refresh: Boolean(refresh), versions }, '首次拒绝后显示「' + alert + '」').toEqual({
      refresh: true,
      versions: [1, 2],
    });
  });

  it('版本失效后重新打开报名页，重选重填可按新版本提交', async () => {
    const t = await openRegistration([
      ...memberReads(true, [], 1),
      rejection(21036, '报名表版本不匹配或已失效'),
      ...memberReads(true, [], 2),
      submitted,
      page([ownRow]),
      ok(ownRow),
    ]);
    await wrapper.get('#q-note').setValue('合成输入');
    await submit();
    const rejected = Boolean(wrapper.get('[role=alert]').text());
    wrapper.unmount();
    await mountRegistration();
    await wrapper.get('#q-note').setValue('重新填写的合成输入');
    await submit();
    expect({
      rejected,
      versions: writes(t).map((r) => (r.body as { formVersion: number }).formVersion),
      pending: wrapper.text().includes('待审核'),
      form: wrapper.find('form').exists(),
    }).toEqual({ rejected: true, versions: [1, 2], pending: true, form: false });
  });

  it('旧版继续锁住，换题换场次后须重选、重填并再次确认', async () => {
    const next = { fieldCode: 'newNote', sessionId: 'synthetic-new-session' };
    const t = await openRegistration([
      ...memberReads(true, [], 1),
      rejection(21036, '报名表版本不匹配或已失效'),
      ...memberReads(true, [], 1),
      ...memberReads(true, [], 2, next),
      submitted,
      page([ownRow]),
      ok(ownRow),
    ]);
    await wrapper.get('#q-note').setValue('旧题合成输入');
    await submit();
    const beforeRefresh = t.requests.length;
    await submit();
    expect(t.requests).toHaveLength(beforeRefresh);
    await click('刷新定义并核对');
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined();
    await submit();
    expect(findButton('刷新定义并核对')).toBeDefined();
    await click('刷新定义并核对');
    expect(t.requests.slice(beforeRefresh).map((r) => r.method)).toEqual(Array(8).fill('GET'));
    expect(wrapper.find('#q-note').exists()).toBe(false);
    expect(wrapper.get<HTMLInputElement>('fieldset input').element.checked).toBe(false);
    await submit();
    expect(showConfirmDialog).toHaveBeenCalledTimes(1);
    await wrapper.get('fieldset input').setValue(true);
    await wrapper.get('#q-newNote').setValue('新题合成输入');
    vi.mocked(showConfirmDialog).mockRejectedValueOnce('cancel');
    await submit();
    expect(writes(t)).toHaveLength(1);
    await submit();
    expect(showConfirmDialog).toHaveBeenCalledTimes(3);
    const commands = writes(t);
    expect(commands.map((r) => r.method)).toEqual(['POST', 'POST']);
    const oldBody = commands[0]!.body as { operationKey: string; formVersion: number };
    expect(oldBody.formVersion).toBe(1);
    expect(commands[1]!.body).toEqual({
      operationKey: expect.any(String),
      formVersion: 2,
      answers: [{ fieldCode: next.fieldCode, value: '新题合成输入' }],
      preferences: [{ sessionId: next.sessionId, positionIds: [] }],
    });
    expect(commands[1]!.body).not.toMatchObject({ operationKey: oldBody.operationKey });
    expect(wrapper.text()).toContain('待审核');
  });

  it('刷新定义读取失败后可在当前页重读，全程不会自动补发报名', async () => {
    const failedReads = memberReads(true, [], 2);
    failedReads[1] = rejection(50300, '服务暂不可用');
    const t = await openRegistration([
      ...memberReads(true, [], 1),
      rejection(21036, '报名表已失效'),
      ...failedReads,
      ...memberReads(true, [], 2),
      submitted,
      page([ownRow]),
      ok(ownRow),
    ]);
    await wrapper.get('#q-note').setValue('合成输入');
    await submit();
    const beforeRefresh = t.requests.length;
    await click('刷新定义并核对');
    expect(wrapper.get('[role=alert]').text()).toContain('服务暂不可用');
    expect(wrapper.find('form').exists()).toBe(false);
    await click('重新读取');
    expect(t.requests.slice(beforeRefresh).map((r) => r.method)).toEqual(Array(8).fill('GET'));
    await wrapper.get('fieldset input').setValue(true);
    await wrapper.get('#q-note').setValue('重新核对的输入');
    await submit();
    expect(writes(t).map((r) => (r.body as { formVersion: number }).formVersion)).toEqual([1, 2]);
    expect(wrapper.text()).toContain('待审核');
  });

  it.each([1, null])('失效后按当前有效定义 %s 提交，兼容无自定义表单', async (version) => {
    const t = await openRegistration([
      ...memberReads(true, [], 2),
      rejection(21036, '报名表已失效'),
      ...memberReads(true, [], version),
      submitted,
      page([ownRow]),
      ok(ownRow),
    ]);
    await wrapper.get('#q-note').setValue('已核对的合成输入');
    await submit();
    await click('刷新定义并核对');
    expect(writes(t)).toHaveLength(1);
    expect(wrapper.find('#q-note').exists()).toBe(version !== null);
    await submit();
    expect(showConfirmDialog).toHaveBeenCalledTimes(2);
    expect(writes(t)[1]?.body).toMatchObject({
      formVersion: version,
      answers: version === null ? [] : [{ fieldCode: 'note', value: '已核对的合成输入' }],
    });
    expect(wrapper.text()).toContain('待审核');
  });

  it('确认弹窗等待期间重读了定义，旧确认不能提交新版本', async () => {
    const confirm = pending<'confirm'>();
    vi.mocked(showConfirmDialog).mockReturnValueOnce(confirm.promise);
    const t = await openRegistration([
      ...memberReads(true, [], 1),
      ...memberReads(true, [], 2),
      submitted,
      page([ownRow]),
      ok(ownRow),
    ]);
    await wrapper.get('#q-note').setValue('旧版合成输入');
    await submit();
    expect(showConfirmDialog).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('srvf:resume'));
    await flushPromises();
    confirm.resolve('confirm');
    await flushPromises();
    expect(writes(t)).toHaveLength(0);
    await wrapper.get('fieldset input').setValue(true);
    await wrapper.get('#q-note').setValue('新版合成输入');
    await submit();
    expect(showConfirmDialog).toHaveBeenCalledTimes(2);
    expect(writes(t).map((r) => (r.body as { formVersion: number }).formVersion)).toEqual([2]);
    expect(wrapper.text()).toContain('待审核');
  });
});

const directory = page([
  { activityId: activity, title, relationship: 'initiator', statusCode: 'published' },
]);
const options = ok([]);
const detail = ok({
  activity: {
    id: activity,
    title,
    statusCode: 'published',
    allocationModeCode: 'qualification_rank',
    location: '合成场地',
    startAt,
    endAt,
  },
  publishReview: { status: null },
  myResponsibility: { canManageRegistrations: true },
});
function roster(statusCode: string) {
  return page([
    {
      activityId: activity,
      registrationId: registration,
      statusCode,
      member: { label: '合成队员' },
    },
  ]);
}
const admitted = ok({ activityId: activity, registrationId: registration, statusCode: 'pass' });
function activityReads(last: Reply) {
  return [directory, options, detail, last];
}
async function click(label: string) {
  const button = findButton(label);
  if (!button) throw new Error('缺少按钮 ' + label);
  await button.trigger('click');
  await flushPromises();
}
describe('发起人初次发布审核', () => {
  const form = (version: number) =>
    ok({
      version,
      fields: [
        { ...noteField, fieldCode: 'attachment', typeCode: 'file', label: '活动材料' },
        {
          ...noteField,
          fieldCode: 'optional',
          typeCode: 'file',
          label: '补充材料',
          required: false,
        },
      ],
    });
  const draftList = page([
    { activityId: activity, title, relationship: 'initiator', statusCode: 'draft' },
  ]);
  const draftDetail = (status: null | 'pending' | 'returned', reviewId = 'fixture-review') =>
    ok({
      activity: {
        id: activity,
        title,
        statusCode: 'draft',
        allocationModeCode: 'first_come',
        location: '合成场地',
        startAt,
        endAt,
      },
      publishReview: { status, latestRequestId: status === null ? null : reviewId },
      myResponsibility: null,
    });
  const reads = (status: null | 'pending' | 'returned', reviewId?: string) => [
    draftList,
    options,
    draftDetail(status, reviewId),
    ok({ activityId: activity, metricSelectionRevision: 1, metricRequirementCode: 'not_required' }),
    page([{ sessionId: 'fixture-session', name: '合成场次' }]),
    page([]),
  ];
  async function openDraft(afterOpen: Reply[]) {
    const t = new FakeTransport([draftList, options, ...reads(null), ...afterOpen]);
    ports.ordinaryActivities = ordinaryActivities(t);
    wrapper = mount(OrdinaryActivityPage);
    await flushPromises();
    await click(title);
    return t;
  }
  const receipt =
    (status = 'pending', overrides: Record<string, unknown> = {}) =>
    async ({ body }: WireRequest) =>
      ok({
        ...(body as object),
        id: 'fixture-review',
        activityId: activity,
        requestType: 'initial',
        status,
        directPublish: false,
        ...overrides,
      });
  it('核对必填文件，取消不写，确认后仅写一条初次待审', async () => {
    vi.mocked(showConfirmDialog).mockRejectedValueOnce('cancel');
    const confirm = pending<'confirm'>();
    vi.mocked(showConfirmDialog).mockReturnValueOnce(confirm.promise);
    const t = await openDraft([form(1), form(1), receipt(), ...reads('pending')]);
    await click('提交发布审核');
    expect(writes(t)).toHaveLength(0);
    const dialog = vi.mocked(showConfirmDialog).mock.calls[0]?.[0];
    expect(dialog?.message).toContain('必填文件：活动材料');
    expect(dialog?.message).not.toContain('补充材料');
    await click('提交发布审核');
    expect(findButton('提交发布审核')?.element.disabled).toBe(true);
    await click('提交发布审核');
    expect(writes(t)).toHaveLength(0);
    expect(showConfirmDialog).toHaveBeenCalledTimes(2);
    confirm.resolve('confirm');
    await flushPromises();
    expect(writes(t)).toEqual([
      expect.objectContaining({
        method: 'POST',
        path: '/api/app/v1/my/managed-activities/' + activity + '/publish-reviews',
        body: {
          operationKey: expect.any(String),
          confirmation: true,
          expectedRegistrationFormVersion: 1,
        },
        retry: 'none',
      }),
    ]);
    expect(wrapper.get('[role=status]').text()).toContain('等待独立审核');
    expect(findButton('提交发布审核')).toBeUndefined();
  });
  it('锁内发现换版后需重新预览和确认，并以新操作键提交', async () => {
    const t = await openDraft([
      form(1),
      rejection(21036, '报名表版本不匹配'),
      form(2),
      receipt(),
      ...reads('pending'),
    ]);
    await click('提交发布审核');
    expect(wrapper.get('[role=status]').text()).toContain('报名表已变化');
    expect(writes(t)).toHaveLength(1);
    await click('提交发布审核');
    expect(showConfirmDialog).toHaveBeenCalledTimes(2);
    const [old, next] = writes(t).map(
      (r) =>
        r.body as {
          operationKey: string;
          expectedRegistrationFormVersion: number;
        },
    );
    expect(old?.expectedRegistrationFormVersion).toBe(1);
    expect(next?.expectedRegistrationFormVersion).toBe(2);
    expect(next?.operationKey).not.toBe(old?.operationKey);
  });
  it('没有自定义表时提交显式 null，表单读取失败不会盲提', async () => {
    const t = await openDraft([
      new Error('form GET failed'),
      ok(null),
      receipt(),
      ...reads('pending'),
    ]);
    await click('提交发布审核');
    expect(showConfirmDialog).not.toHaveBeenCalled();
    expect(writes(t)).toHaveLength(0);
    await click('提交发布审核');
    expect(writes(t)[0]?.body).toMatchObject({ expectedRegistrationFormVersion: null });
    expect(wrapper.get('[role=status]').text()).toContain('等待独立审核');
  });
  it.each([
    ['服务端已推进审核', 'unknown', 'returned'],
    ['请求未落地', 'not-sent', 'pending'],
  ] as const)('%s：丢失回执后以同键核对，不再确认或生成新键', async (_, delivery, status) => {
    const t = await openDraft([
      form(1),
      new DeliveryError(delivery),
      ...reads(status === 'returned' ? 'returned' : null),
      receipt(status),
      ...reads(status),
    ]);
    await click('提交发布审核');
    expect(wrapper.get('[role=status]').text()).toContain('结果尚未确认');
    await click('刷新记录');
    await click('用原操作核对提审');
    expect(showConfirmDialog).toHaveBeenCalledTimes(1);
    expect(writes(t)).toHaveLength(2);
    expect(writes(t)[1]?.body).toEqual(writes(t)[0]?.body);
    expect(wrapper.get('[role=status]').text()).toContain(
      status === 'returned' ? '审核状态已更新' : '等待独立审核',
    );
  });
  it.each([
    [20032, '活动已有待处理的发布审核'],
    [20143, '该提审操作标识已用于其他内容'],
  ] as const)('同键核对收到明确冲突 %i 后只读刷新并终止旧确认', async (code, reason) => {
    const t = await openDraft([
      form(1),
      new DeliveryError('not-sent'),
      rejection(code, reason),
      ...reads('pending', 'other-review'),
      ...reads('returned', 'other-review'),
      form(2),
      receipt(),
      ...reads('pending'),
    ]);
    await click('提交发布审核');
    const beforeRetry = t.requests.length;
    await click('用原操作核对提审');
    expect(t.requests.slice(beforeRetry).map((r) => r.method)).toEqual([
      'POST',
      'GET',
      'GET',
      'GET',
      'GET',
      'GET',
      'GET',
    ]);
    expect(writes(t)[1]?.body).toEqual(writes(t)[0]?.body);
    expect(wrapper.get('[role=status]').text()).toContain('本次提审未提交：' + reason);
    expect(findButton('用原操作核对提审')).toBeUndefined();
    expect(findButton('提交发布审核')).toBeUndefined();
    await click('刷新记录');
    expect(writes(t)).toHaveLength(2);
    await click('提交发布审核');
    expect(showConfirmDialog).toHaveBeenCalledTimes(2);
    expect(writes(t)).toHaveLength(3);
    expect(writes(t)[2]?.body).toMatchObject({
      expectedRegistrationFormVersion: 2,
      operationKey: expect.any(String),
    });
    expect(writes(t)[2]?.body).not.toMatchObject({
      operationKey: (writes(t)[0]?.body as { operationKey: string }).operationKey,
    });
  });
  it('非 409 的冲突信封仍是未知结果，保留原确认直到离开本页', async () => {
    const t = await openDraft([
      form(1),
      new DeliveryError('unknown'),
      { ...rejection(20032, '活动已有待处理的发布审核'), status: 502 },
      draftList,
      options,
      ...reads('pending'),
    ]);
    await click('提交发布审核');
    await click('用原操作核对提审');
    expect(writes(t)[1]?.body).toEqual(writes(t)[0]?.body);
    expect(findButton('用原操作核对提审')).toBeDefined();
    expect(wrapper.get('[role=status]').text()).toContain('重新加载本页后无法恢复原操作');
    wrapper.unmount();
    wrapper = mount(OrdinaryActivityPage);
    await flushPromises();
    await click(title);
    expect(findButton('用原操作核对提审')).toBeUndefined();
    expect(findButton('提交发布审核')).toBeUndefined();
    expect(writes(t)).toHaveLength(2);
    expect(wrapper.text()).toContain('状态：待发布审核');
  });
  it('明确冲突后即使刷新失败，也不得用旧确认补发', async () => {
    const t = await openDraft([
      form(1),
      new DeliveryError('not-sent'),
      rejection(20032, '活动已有待处理的发布审核'),
      new Error('readback failed'),
      options,
      ...reads('returned', 'other-review'),
    ]);
    await click('提交发布审核');
    await click('用原操作核对提审');
    expect(wrapper.get('[role=status]').text()).toContain('当前记录读取失败，请刷新记录');
    expect(findButton('用原操作核对提审')).toBeUndefined();
    expect(findButton('提交发布审核')).toBeUndefined();
    await click('刷新记录');
    expect(findButton('提交发布审核')?.element.disabled).toBe(false);
    expect(writes(t)).toHaveLength(2);
  });
  it('回执绑定错误不得报成功；有效回执与读回不符时刷新不重发', async () => {
    const t = await openDraft([
      form(1),
      receipt('pending', { operationKey: 'wrong-key' }),
      receipt(),
      ...reads('pending', 'other-review'),
      ...reads('pending'),
    ]);
    await click('提交发布审核');
    expect(wrapper.get('[role=status]').text()).toContain('结果尚未确认');
    await click('用原操作核对提审');
    expect(wrapper.get('[role=status]').text()).toContain('未能核对同一申请');
    expect(findButton('用原操作核对提审')).toBeUndefined();
    await click('刷新记录');
    expect(wrapper.get('[role=status]').text()).toContain('等待独立审核');
    expect(writes(t)).toHaveLength(2);
    expect(writes(t)[1]?.body).toEqual(writes(t)[0]?.body);
  });
});

async function openManager(afterOpen: Reply[]) {
  const t = new FakeTransport([
    directory,
    options,
    ...activityReads(roster('pending')),
    ...afterOpen,
  ]);
  ports.ordinaryActivities = ordinaryActivities(t);
  wrapper = mount(OrdinaryActivityPage);
  await flushPromises();
  await click(title);
  return t;
}
describe('普通活动手工录取页', () => {
  it('同活动错报名回执锁住录取，重读仍待录取后才可手动再办', async () => {
    const wrong = ok({
      activityId: activity,
      registrationId: 'synthetic-other-row',
      statusCode: 'pass',
    });
    const t = await openManager([
      wrong,
      ...activityReads(roster('pending')),
      admitted,
      ...activityReads(roster('pass')),
    ]);
    await click('录取');
    const locked = findButton('录取')!.element.disabled;
    const notice = wrapper.get('[role=status]').text();
    const afterError = t.requests.length;
    await click('刷新记录');
    const recovery = t.requests.slice(afterError).map((r) => r.method);
    const unlocked = !findButton('录取')!.element.disabled;
    await click('录取');
    expect({
      locked,
      warns: notice.includes('录取回执') && notice.includes('请刷新核对'),
      recovery,
      unlocked,
      writes: writes(t).map((r) => r.method),
      final: wrapper.get('[role=status]').text(),
      passed: wrapper.text().includes('已通过'),
      canAdmitAgain: Boolean(findButton('录取')),
    }).toEqual({
      locked: true,
      warns: true,
      recovery: ['GET', 'GET', 'GET', 'GET'],
      unlocked: true,
      writes: ['PATCH', 'PATCH'],
      final: '已录取',
      passed: true,
      canAdmitAgain: false,
    });
  });

  it('录取回执有效但名单读取失败时不报成功，重新打开活动只读恢复', async () => {
    const unavailable = {
      status: 503,
      contentType: 'application/json',
      body: { code: 50300, message: '服务暂不可用' },
    };
    const t = await openManager([
      admitted,
      ...activityReads(unavailable),
      ...activityReads(roster('pass')),
    ]);
    await click('录取');
    const notice = wrapper.get('[role=status]').text();
    const beforeRecovery = t.requests.length;
    await click(title);
    expect({
      notice,
      recovery: t.requests.slice(beforeRecovery).map((r) => r.method),
      writes: writes(t).length,
      passed: wrapper.text().includes('已通过'),
      canAdmitAgain: Boolean(findButton('录取')),
    }).toEqual({
      notice: '服务暂不可用。请刷新核对当前记录后再办理。',
      recovery: ['GET', 'GET', 'GET', 'GET'],
      writes: 1,
      passed: true,
      canAdmitAgain: false,
    });
  });

  it('录取回执通过但同一行读回待录取时，不同时报成功并允许再次写入', async () => {
    const t = await openManager([
      admitted,
      ...activityReads(roster('pending')),
      rejection(21030, '报名记录当前状态不允许此操作'),
    ]);
    await click('录取');
    const success =
      wrapper.find('[role=status]').exists() && wrapper.get('[role=status]').text() === '已录取';
    const pendingRow = wrapper.text().includes('合成队员 · 待录取');
    const retry = findButton('录取');
    const canRepeat = Boolean(retry && !retry.element.disabled);
    if (success && pendingRow && canRepeat) await click('录取');
    expect({
      conflictingActions: success && pendingRow && canRepeat,
      writes: writes(t).length,
    }).toEqual({ conflictingActions: false, writes: 1 });
  });

  it('回执与同一行矛盾时锁住写入，显式刷新失败后仍能重读原活动并人工再办', async () => {
    const t = await openManager([
      admitted,
      ...activityReads(roster('pending')),
      ...activityReads(rejection(50300, '服务暂不可用')),
      ...activityReads(roster('pending')),
      admitted,
      ...activityReads(roster('pass')),
    ]);
    await click('录取');
    expect(wrapper.get('[role=status]').text()).toContain('请刷新核对');
    expect(wrapper.text()).toContain('合成队员 · 待录取');
    expect(findButton('录取')!.element.disabled).toBe(true);
    const beforeRecovery = t.requests.length;
    await click('录取');
    expect(t.requests).toHaveLength(beforeRecovery);
    expect(showConfirmDialog).toHaveBeenCalledTimes(1);
    await click('刷新记录');
    expect(wrapper.get('[role=status]').text()).toContain('服务暂不可用');
    expect(findButton('录取')).toBeUndefined();
    await click('刷新记录');
    const reads = t.requests.slice(beforeRecovery);
    expect(reads.map((r) => r.method)).toEqual(Array(8).fill('GET'));
    expect(reads.slice(0, 4).map((r) => r.path)).toEqual(reads.slice(4).map((r) => r.path));
    expect(writes(t)).toHaveLength(1);
    expect(findButton('录取')!.element.disabled).toBe(false);
    await click('录取');
    expect(writes(t).map((r) => r.method)).toEqual(['PATCH', 'PATCH']);
    expect(showConfirmDialog).toHaveBeenCalledTimes(2);
    expect(wrapper.get('[role=status]').text()).toBe('已录取');
    expect(wrapper.text()).toContain('合成队员 · 已通过');
    expect(findButton('录取')).toBeUndefined();
  });

  it('目标报名缺行时其他行通过也不能证实录取，重读目标行通过后无需重发', async () => {
    const otherRow = page([
      {
        activityId: activity,
        registrationId: 'synthetic-other-row',
        statusCode: 'pass',
        member: { label: '另一合成队员' },
      },
    ]);
    const t = await openManager([
      admitted,
      ...activityReads(otherRow),
      ...activityReads(roster('pass')),
    ]);
    await click('录取');
    expect(wrapper.get('[role=status]').text()).toContain('请刷新核对');
    expect(wrapper.text()).toContain('另一合成队员 · 已通过');
    const beforeRecovery = t.requests.length;
    await click('刷新记录');
    expect(t.requests.slice(beforeRecovery).map((r) => r.method)).toEqual(Array(4).fill('GET'));
    expect(writes(t)).toHaveLength(1);
    expect(wrapper.text()).toContain('合成队员 · 已通过');
    expect(findButton('录取')).toBeUndefined();
  });

  it('显式刷新返回同一报名的两种状态时，须再读到唯一行才能办理', async () => {
    const duplicate = page(
      ['pending', 'pass'].map((statusCode) => ({
        activityId: activity,
        registrationId: registration,
        member: { label: '合成队员' },
        statusCode,
      })),
    );
    const t = await openManager([
      admitted,
      ...activityReads(roster('pending')),
      ...activityReads(duplicate),
      ...activityReads(roster('pass')),
    ]);
    await click('录取');
    await click('刷新记录');
    expect(wrapper.get('[role=status]').text()).toContain('请刷新核对');
    expect(findButton('录取')).toBeUndefined();
    await click('刷新记录');
    expect(writes(t)).toHaveLength(1);
    expect(wrapper.text()).toContain('合成队员 · 已通过');
    expect(findButton('录取')).toBeUndefined();
  });
});

describe('手工录取后连续缺少目标报名', () => {
  const other = {
    activityId: activity,
    registrationId: 'synthetic-other-row',
    member: { label: '第二位队员' },
    statusCode: 'pending',
  };
  function notices() {
    return wrapper
      .findAll('[role=status]')
      .map((item) => item.text())
      .join(' ');
  }

  it('刷新仍缺原报名时保留该队员的提示，再读到通过只产生一次 PATCH', async () => {
    const onlyOther = page([other]);
    const t = await openManager([
      admitted,
      ...activityReads(onlyOther),
      ...activityReads(onlyOther),
      ...activityReads(roster('pass')),
    ]);
    await click('录取');
    expect(notices()).toContain('请刷新核对');
    const afterAdmission = t.requests.length;
    await click('刷新记录');
    expect(t.requests.slice(afterAdmission).map((r) => r.method)).toEqual(Array(4).fill('GET'));
    expect(notices()).toContain('核对');
    expect(notices()).toContain('合成队员');
    expect(wrapper.text()).toContain('第二位队员 · 待录取');
    expect(findButton('录取')!.element.disabled).toBe(false);
    vi.mocked(showConfirmDialog).mockRejectedValueOnce('cancel');
    await click('录取');
    expect(showConfirmDialog).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: expect.stringContaining('第二位队员') }),
    );
    expect(notices()).toContain('合成队员');
    await click('刷新记录');
    expect(t.requests.slice(afterAdmission).map((r) => r.method)).toEqual(Array(8).fill('GET'));
    expect(writes(t).map((r) => r.method)).toEqual(['PATCH']);
    expect(wrapper.text()).toContain('合成队员 · 已通过');
    expect(notices()).not.toContain('核对');
    expect(findButton('录取')).toBeUndefined();
  });

  it('办理其他报名不会覆盖原报名提示，重读原行为待录取后可重新确认', async () => {
    const onlyOther = page([other]);
    const t = await openManager([
      admitted,
      ...activityReads(onlyOther),
      ...activityReads(onlyOther),
      ok({ activityId: activity, registrationId: other.registrationId, statusCode: 'pass' }),
      ...activityReads(page([{ ...other, statusCode: 'pass' }])),
      ...activityReads(roster('pending')),
      admitted,
      ...activityReads(roster('pass')),
    ]);
    await click('录取');
    await click('刷新记录');
    await click('录取');
    expect(wrapper.text()).toContain('第二位队员 · 已通过');
    expect(notices()).toContain('合成队员');
    expect(notices()).toContain('核对');
    const afterOther = t.requests.length;
    await click('刷新记录');
    expect(t.requests.slice(afterOther).map((r) => r.method)).toEqual(Array(4).fill('GET'));
    expect(notices()).not.toContain('请刷新核对');
    expect(wrapper.text()).toContain('合成队员 · 待录取');
    expect(findButton('录取')!.element.disabled).toBe(false);
    expect(showConfirmDialog).toHaveBeenCalledTimes(2);
    expect(writes(t)).toHaveLength(2);
    await click('录取');
    expect(showConfirmDialog).toHaveBeenCalledTimes(3);
    expect(writes(t).map((r) => [r.method, r.path.split('/').at(-2)])).toEqual([
      ['PATCH', registration],
      ['PATCH', other.registrationId],
      ['PATCH', registration],
    ]);
    expect(wrapper.text()).toContain('合成队员 · 已通过');
  });
});
