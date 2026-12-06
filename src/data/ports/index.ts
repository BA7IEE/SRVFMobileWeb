import type * as M from '../models';
import type { OrdinaryActivityPort } from '../wire/ordinary-activity';
export type Ports = {
  ordinaryActivities?: OrdinaryActivityPort;
  passwordRecovery?: {
    sendCode(phone: string): Promise<number>;
    reset(phone: string, code: string, newPassword: string): Promise<void>;
  };
  wecom?: {
    authorizeLogin(returnPath: string): Promise<string>;
    authorizeBinding(): Promise<string>;
    login(code: string, state: string): Promise<{ session: M.Session; returnPath: string }>;
    bound(): Promise<boolean>;
    bind(code: string, state: string, password: string): Promise<boolean>;
  };
  auth: {
    restoreSession(): Promise<M.Session | null>;
    login(account: string, password: string): Promise<M.Session>;
    refreshSession(session: M.Session): Promise<M.Session>;
    logout(): Promise<void>;
    getCurrentMember(session: M.Session): Promise<M.CurrentMember>;
    getCapabilities(session: M.Session): Promise<{ managed: boolean }>;
    getLoginOptions(): M.LoginOption[];
    changePassword(oldPassword: string, newPassword: string): Promise<void>;
  };
  activities: {
    list(
      query: { keyword: string; type: string; available: boolean; page: number },
      signal?: AbortSignal,
    ): Promise<M.PageResult<M.ActivityListItem>>;
    getDetail(id: string): Promise<M.ActivityDetail>;
    getMyParticipationContext(id: string): Promise<M.RegistrationResult | null>;
  };
  registrations: {
    getForm(id: string): Promise<M.RegistrationFormDefinition>;
    submit(intent: M.RegistrationIntent): Promise<M.RegistrationResult>;
    getResult(id: string): Promise<M.RegistrationResult | null>;
    getSessionResults?(
      registrationId: string,
      activityId: string,
    ): Promise<Pick<M.RegistrationResult, 'serverStatus' | 'sessionResults'>>;
    cancel(id: string): Promise<void>;
    getMyActivities(): Promise<M.RegistrationResult[]>;
  };
  insurance: {
    getMyOverview(): Promise<M.InsuranceOverview>;
    getEligibilityForActivity(id: string): Promise<M.ActivityInsuranceEligibility>;
    createSelf(input: M.InsuranceInput): Promise<void>;
    updateSelf(id: string, input: M.InsuranceInput, version: number): Promise<void>;
    deleteSelf(id: string, version: number): Promise<void>;
  };
  attendance: {
    getMyState(activityId: string, sessionId: string): Promise<M.PunchState>;
    getMyHiddenSession?(
      activityId: string,
      sessionId: string,
    ): Promise<{ title: string; state: M.PunchState } | null>;
    submitPunch(intent: M.PunchIntent): Promise<M.PunchReceipt>;
    getMemberCredential(): Promise<string>;
  };
  managed: {
    listPage?(page: number): Promise<{
      items: {
        activityId: string;
        title: string;
        relationship: 'initiator' | 'owner' | 'collaborator';
        statusCode: string;
        canReadRoster: boolean;
      }[];
      page: number;
      total: number;
      pageSize: number;
    }>;
    listActivities(): Promise<M.ActivityListItem[]>;
    getScope(id: string): Promise<M.ManagedActivityScope>;
    listRegistrations(id: string): Promise<M.ManagedRegistration[]>;
    executeAllowedReview(
      id: string,
      ids: string[],
    ): Promise<{ id: string; success: boolean; message: string }[]>;
    getOnsiteOverview(id: string, sessionId: string): Promise<M.OnsiteOverview>;
    getQr(
      id: string,
      sessionId: string,
      action: M.PunchAction,
      operation: 'read' | 'issue' | 'revoke',
      key?: string,
    ): Promise<M.QrCredential | null>;
    staffScan(
      id: string,
      sessionId: string,
      credential: string,
      action: M.PunchAction,
      key: string,
      expectedIdentityId: string,
    ): Promise<M.PunchReceipt>;
    proxyPunch(
      id: string,
      sessionId: string,
      personId: string,
      action: M.PunchAction,
      reason: string,
      key: string,
    ): Promise<M.PunchReceipt>;
  };
  participation: {
    getSummary(): Promise<M.ParticipationSummary>;
    listRecords(): Promise<M.ParticipationRecord[]>;
    getRecordDetail(id: string, activityId?: string): Promise<M.ParticipationRecord>;
  };
  memberHome?: {
    listCertificates(page?: number): Promise<M.PageResult<M.CertificateRecord>>;
    listNotices(page?: number): Promise<M.PageResult<M.NoticeSummary>>;
    getNotice(id: string): Promise<M.NoticeDetail>;
    markNoticeRead(id: string): Promise<void>;
    unreadCount(): Promise<number>;
    listContents(page?: number): Promise<M.PageResult<M.ContentSummary>>;
    getContent(id: string): Promise<M.ContentDetail>;
    getProfile(): Promise<M.SelfProfile>;
    updateNickname(nickname: string): Promise<M.SelfProfile>;
    getAvatar(): Promise<M.AccountAvatar | null>;
    getTeamJoin(): Promise<M.TeamJoinProgress | null>;
    getFeedback(activityId: string): Promise<M.ActivityFeedbackState>;
    submitFeedback(
      activityId: string,
      rating: number,
      comment: string | null,
    ): Promise<M.ActivityFeedbackState>;
  };
  controls?: M.ScenarioControl;
};
