import type { Ports } from '../ports';
import type {
  ActivityListItem,
  ParticipationRecord,
  RegistrationResult,
  SelfInsurance,
} from '../models';
import { createWire } from '../wire/operations';
import { activityRegistrationForm } from '../wire/activity';
import {
  appError,
  fail,
  RegistrationFormVersionError,
  RegistrationUploadError,
} from '../../shared/errors';
import { registrationWindowMessage } from '../../shared/registration-window';

async function readPage<T>(
  page: number | undefined,
  load: (page: number) => Promise<{ items: T[]; total: number; page: number; pageSize: number }>,
) {
  const pageNumber = page ?? 1;
  const result = await load(pageNumber);
  const expected = Math.max(
    0,
    Math.min(result.pageSize, result.total - (pageNumber - 1) * result.pageSize),
  );
  if (result.page !== pageNumber || result.pageSize !== 20 || result.items.length !== expected)
    throw fail('contract-mismatch', '分页回执不一致');
  return {
    items: result.items,
    total: result.total,
    page: result.page,
    hasMore: result.page * result.pageSize < result.total,
  };
}

export function connectMember(
  ports: Ports,
  wire: ReturnType<typeof createWire>,
  captureIdentity = (): (() => void) => () => {},
) {
  type DirectoryRow = Awaited<ReturnType<typeof wire.listActivities>>['items'][number];
  function item(r: DirectoryRow): ActivityListItem {
    return {
      ...r,
      phase: Date.parse(r.endAt) <= Date.now() ? 'ended' : 'published',
      invitation: r.registrationMode === 'invitation_only',
      summary: '',
    };
  }
  ports.activities.list = async ({ keyword, type, page, available }) => {
    const r = available
      ? await wire.listAvailable(page)
      : await wire.listActivities({
          q: keyword || undefined,
          type: type || undefined,
          page,
          pageSize: 20,
        });
    return { ...r, items: r.items.map(item), hasMore: r.page * r.pageSize < r.total };
  };
  ports.activities.getDetail = async (id) => {
    const d = await wire.getActivity(id);
    const now = Date.now();
    const timeBlock = registrationWindowMessage(d.registrationDeadline, d.endAt, now);
    const pending = d.myInvitations.filter(
      (invite) => invite.status === 'pending' && Date.parse(invite.expiresAt) > now,
    );
    const openWindow = !timeBlock && d.phase !== 'ended';
    const publicRegistrationOpen = openWindow && d.publicRegistrationOpen;
    const invite = pending.length === 1 ? pending[0] : undefined;
    const session = d.sessions.find((entry) => entry.id === invite?.sessionId);
    const targetMatches =
      invite?.scope === 'activity'
        ? !invite.sessionId && !invite.positionId
        : invite?.scope === 'session'
          ? Boolean(session) && !invite.positionId
          : invite?.scope === 'position' &&
            session?.positions.some((position) => position.id === invite.positionId);
    const registrationInvite = openWindow && targetMatches ? invite : undefined;
    const registrationInviteReason =
      openWindow && pending.length && !registrationInvite
        ? '当前邀请无法在此确认，请联系活动负责人。'
        : undefined;
    const open = publicRegistrationOpen || Boolean(registrationInvite);
    return {
      ...item(d),
      description: d.description ?? '',
      phase: d.phase === 'ended' ? 'ended' : open ? 'open' : 'closed',
      sessions: activityRegistrationForm(d).sessions,
      qualification: d.qualification,
      registrationDeadline: d.registrationDeadline,
      publicRegistrationOpen,
      registrationInvite,
      registrationInviteReason,
      registration: open
        ? { state: 'allowed' }
        : {
            state: 'denied',
            reason: timeBlock ?? registrationInviteReason ?? '当前活动暂不可报名',
          },
      historical: d.phase === 'ended',
      canEdit: false,
      canCancel: false,
    };
  };
  ports.registrations.getForm = async (id) => activityRegistrationForm(await wire.getActivity(id));
  ports.insurance.getMyOverview = async () => {
    const self: SelfInsurance[] = [];
    for (let page = 1; ; page++) {
      const result = await wire.listInsurances(page);
      const expectedCount = Math.max(0, Math.min(20, result.total - (page - 1) * 20));
      if (result.page !== page || result.pageSize !== 20 || result.items.length !== expectedCount)
        throw fail('contract-mismatch', '保险分页回执不一致');
      self.push(...result.items);
      if (page * result.pageSize >= result.total) return { self, team: null };
    }
  };
  ports.insurance.createSelf = async (input) => {
    await wire.createInsurance(input);
  };
  ports.insurance.updateSelf = async (id, input, version) => {
    await wire.updateInsurance(id, input, version);
  };
  ports.insurance.deleteSelf = async (id, version) => {
    await wire.deleteInsurance(id, version);
  };
  ports.insurance.getEligibilityForActivity = async (id) => {
    const { required, eligible } = await wire.registrationInsurance(id).catch((error: unknown) => {
      const failure = appError(error);
      if (['network', 'service-unavailable', 'contract-mismatch'].includes(failure.kind)) {
        throw fail(
          failure.kind,
          '暂时无法核对保险条件，请重新读取；仍无法确认时，请联系活动负责人。',
        );
      }
      throw error;
    });
    return {
      activityId: id,
      required,
      status: eligible ? 'eligible' : 'ineligible',
      explanation: !required ? '活动未要求保险' : eligible ? '符合本次报名条件' : '请补齐保险资料',
      checkedAt: new Date().toISOString(),
    };
  };
  type OwnRow = Awaited<ReturnType<typeof wire.listOwnRegistrations>>['items'][number];
  function result(r: OwnRow): RegistrationResult {
    return {
      id: r.id,
      activityId: r.activityId,
      title: r.title,
      status: r.statusCode === 'cancelled' ? 'cancelled' : 'submitted',
      serverStatus: r.statusCode,
      phase: Date.parse(r.endAt) <= Date.now() ? 'ended' : 'published',
      sessions: [],
      canCancel:
        r.statusCode === 'pending' || r.statusCode === 'pass' || r.statusCode === 'waitlisted',
      canEdit: false,
    };
  }
  const own = async (activityId?: string) => {
    const found: RegistrationResult[] = [];
    for (let page = 1; ; page++) {
      const r = await wire.listOwnRegistrations(page);
      if (r.page !== page) throw fail('contract-mismatch', '报名分页回执不一致');
      found.push(...r.items.map(result).filter((x) => !activityId || x.activityId === activityId));
      if (r.page * r.pageSize >= r.total || !r.items.length) return found;
    }
  };
  async function ownDetail(registrationId: string, activityId: string) {
    const detail = await wire.getOwnRegistration(registrationId);
    if (detail.activityId !== activityId)
      throw fail('contract-mismatch', '报名详情与当前活动不一致');
    return detail;
  }
  ports.registrations.getSessionResults = async (registrationId, activityId) => {
    const detail = await ownDetail(registrationId, activityId);
    return { serverStatus: detail.statusCode, sessionResults: detail.sessionResults };
  };
  async function withSessionResults(
    row: RegistrationResult,
    assertIdentity: () => void,
  ): Promise<RegistrationResult> {
    // A failed detail read must not replace the confirmed list row or imply an empty projection.
    const detail = await ownDetail(row.id, row.activityId).catch(() => undefined);
    assertIdentity();
    if (!detail) return { ...row, sessionResultsUnavailable: true };
    return {
      ...row,
      status: detail.statusCode === 'cancelled' ? 'cancelled' : 'submitted',
      serverStatus: detail.statusCode,
      canCancel: ['pending', 'pass', 'waitlisted'].includes(detail.statusCode),
      sessionResults: detail.sessionResults,
    };
  }
  ports.registrations.getMyActivities = async () => {
    const found: RegistrationResult[] = [];
    for (let page = 1; ; page++) {
      const r = await wire.listMyActivities(page);
      if (r.page !== page || r.pageSize !== 20)
        throw fail('contract-mismatch', '我的活动分页回执不一致');
      found.push(
        ...r.items.map((row) => ({
          id: row.myRegistrationId,
          activityId: row.activityId,
          title: row.title,
          schedule: { startAt: row.startAt, endAt: row.endAt, location: row.location },
          status:
            row.myRegistrationStatusCode === 'cancelled'
              ? ('cancelled' as const)
              : ('submitted' as const),
          serverStatus: row.myRegistrationStatusCode,
          activityStatusCode: row.statusCode,
          phase:
            row.statusCode === 'cancelled'
              ? ('cancelled' as const)
              : row.statusCode === 'completed' || Date.parse(row.endAt) <= Date.now()
                ? ('ended' as const)
                : ('published' as const),
          sessions: [],
          canCancel:
            row.myRegistrationStatusCode === 'pending' ||
            row.myRegistrationStatusCode === 'pass' ||
            row.myRegistrationStatusCode === 'waitlisted',
          canEdit: false,
        })),
      );
      if (r.page * r.pageSize >= r.total || !r.items.length) return found;
    }
  };
  ports.registrations.cancel = async (activityId) => {
    const rows = await own(activityId);
    const target = rows.find(
      (row) =>
        row.serverStatus === 'pending' ||
        row.serverStatus === 'pass' ||
        row.serverStatus === 'waitlisted',
    );
    if (!target) throw fail('business-rejected', '当前不能取消报名');
    const updated = await wire.cancelOwnRegistration(target.id);
    if (updated.statusCode !== 'cancelled' || updated.id !== target.id)
      throw fail('contract-mismatch', '取消回执不是已取消');
  };
  ports.registrations.getResult = async (id) => {
    const assertIdentity = captureIdentity();
    const rows = await own(id);
    assertIdentity();
    const row = rows.find((x) => x.status !== 'cancelled') ?? rows[0];
    return row ? withSessionResults(row, assertIdentity) : null;
  };
  ports.activities.getMyParticipationContext = ports.registrations.getResult;
  ports.attendance.getMyHiddenSession = async (activityId, sessionId) => {
    // A session identity may outlive a registration. Confirm current approval or responsibility.
    const state = await ports.attendance.getMyState(activityId, sessionId);
    const registrations = await own(activityId).catch(() => []);
    const passed = registrations.find((row) => row.serverStatus === 'pass');
    if (passed) return { title: passed.title, state };
    const scope = await wire.getManagedResponsibility(activityId).catch(() => null);
    return scope && scope.attendance.state !== 'unknown' ? { title: scope.title, state } : null;
  };
  ports.registrations.submit = async (intent) => {
    const assertIdentity = captureIdentity();
    const answers: Parameters<typeof wire.register>[1]['answers'] = [];
    const expirations: number[] = [];
    const expired = () => new RegistrationUploadError('附件会话已过期，请重新上传并提交。');
    for (const [fieldCode, value] of Object.entries(intent.answers)) {
      if (value === undefined) continue;
      if (!(value instanceof File)) {
        answers.push({ fieldCode, value });
        continue;
      }
      assertIdentity();
      try {
        const session = await wire.createUploadSession(intent.activityId);
        assertIdentity();
        if (session.formVersion !== intent.formVersion) throw new RegistrationFormVersionError();
        const expiresAt = Date.parse(session.expiresAt);
        if (expiresAt <= Date.now()) throw expired();
        await wire.upload(intent.activityId, session.id, session.token, value);
        answers.push({ fieldCode, uploadSessionId: session.id });
        expirations.push(expiresAt);
      } catch (error) {
        const { kind, message } = appError(error);
        if (
          error instanceof RegistrationFormVersionError ||
          error instanceof RegistrationUploadError ||
          kind === 'unauthenticated' ||
          kind === 'cancelled'
        )
          throw error;
        const detail = kind === 'result-unknown' ? '未收到附件回执' : message;
        throw new RegistrationUploadError(`附件上传未完成：${detail}。请重新上传并提交。`);
      }
    }
    if (expirations.some((expiresAt) => expiresAt <= Date.now())) throw expired();
    assertIdentity();
    const receipt = await wire
      .register(
        intent.activityId,
        {
          operationKey: intent.key,
          formVersion: intent.formVersion,
          preferences: intent.preferences,
          answers,
        },
        intent.invitationId,
      )
      .catch((error: unknown) => {
        if (appError(error).kind === 'contract-mismatch')
          throw fail('result-unknown', '报名回执无法确认，请查询原报名结果');
        throw error;
      });
    try {
      assertIdentity();
      const row = (await own(intent.activityId)).find((r) => r.id === receipt.registrationId);
      assertIdentity();
      if (row) return await withSessionResults(row, assertIdentity);
    } catch {
      /* The write already has a receipt. Never retry it on a failed read. */
    }
    throw fail('result-unknown', '报名已收件，暂未取得本人记录，请查看我的活动');
  };
  ports.memberHome = {
    listCertificates: (page) => readPage(page, wire.listCertificates),
    listNotices: (page) => readPage(page, wire.listNotices),
    getNotice: wire.getNotice,
    markNoticeRead: wire.markNoticeRead,
    unreadCount: wire.unreadCount,
    listContents: (page) => readPage(page, wire.listContents),
    getContent: wire.getContent,
    getProfile: wire.getProfile,
    updateNickname: wire.updateNickname,
    getAvatar: wire.getAvatar,
    getTeamJoin: wire.getTeamJoinCurrent,
    getFeedback: wire.getFeedback,
    submitFeedback: wire.submitFeedback,
  };
  type LedgerRow = Awaited<ReturnType<typeof wire.ledger>>['items'][number];
  async function readLedger(activityId?: string, entryId?: string, filterByEntry = false) {
    const rows: LedgerRow[] = [];
    for (let page = 1; ; page++) {
      const ledger = await wire.ledger(activityId, page, filterByEntry ? entryId : undefined);
      if (ledger.page !== page) throw fail('contract-mismatch', '参与账本分页回执不一致');
      if (activityId && ledger.items.some((row) => row.activityId !== activityId))
        throw fail('contract-mismatch', '账本回执与当前活动不一致');
      if (filterByEntry && ledger.items.some((row) => row.entryKey !== entryId))
        throw fail('contract-mismatch', '账本回执与当前分录不一致');
      rows.push(...ledger.items);
      if (entryId && ledger.items.some((row) => row.entryKey === entryId)) return rows;
      if (ledger.page * ledger.pageSize >= ledger.total || !ledger.items.length) return rows;
    }
  }
  function ledgerRecord(
    row: LedgerRow,
    title?: string,
    activity?: Awaited<ReturnType<typeof wire.getActivity>>,
  ): ParticipationRecord {
    const match = activity?.id === row.activityId ? activity : undefined;
    return {
      id: row.entryKey,
      title: match?.title ?? title ?? '活动名称暂不可读',
      session: match?.sessions.find((session) => session.id === row.sessionId)?.name ?? '',
      activityId: row.activityId,
      activityDetailsAvailable: Boolean(match),
      ledgerDate: row.ledgerDate,
      entryTypeCode: row.entryTypeCode,
      attendanceSegments: row.attendanceSegments,
      status: 'recognized',
      hours: String(row.serviceHoursDelta),
      points: String(row.creditedPointsDelta),
      historical: match?.phase === 'ended',
    };
  }
  ports.participation.listRecords = async () => {
    const assertIdentity = captureIdentity();
    const rows = await readLedger();
    assertIdentity();
    if (!rows.length) return [];
    const ownActivities = await ports.registrations.getMyActivities().catch(() => []);
    assertIdentity();
    const titles = new Map(ownActivities.map((activity) => [activity.activityId, activity.title]));
    const missing = [...new Set(rows.map((row) => row.activityId))].filter((id) => !titles.has(id));
    for (let index = 0; index < missing.length; index += 4) {
      const activities = await Promise.all(
        missing.slice(index, index + 4).map(async (id) => {
          const activity = await wire.getActivity(id).catch(() => undefined);
          return activity?.id === id ? activity : undefined;
        }),
      );
      assertIdentity();
      for (const activity of activities) if (activity) titles.set(activity.id, activity.title);
    }
    return rows.map((row) => ledgerRecord(row, titles.get(row.activityId)));
  };
  ports.participation.getRecordDetail = async (id, activityId) => {
    const assertIdentity = captureIdentity();
    // Old API versions reject the new detail filter. Keep the existing record readable.
    const rows = await readLedger(activityId, id, true).catch((error) => {
      if (appError(error).kind !== 'validation') throw error;
      assertIdentity();
      return readLedger(activityId, id);
    });
    const row = rows.find((entry) => entry.entryKey === id);
    assertIdentity();
    if (!row) throw fail('not-found', '未找到本人账本记录');
    const activity = await wire.getActivity(row.activityId).catch(() => undefined);
    assertIdentity();
    return ledgerRecord(row, undefined, activity);
  };
}
