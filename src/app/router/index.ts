import { createRouter, createWebHashHistory } from 'vue-router';
import { useAuth } from '../../features/auth/store';
import { captureWecomReturn } from '../../features/auth/wecom-return';
import { getData } from '../../data';
import { safeTarget } from './safe-target';
import { appError } from '../../shared/errors';
captureWecomReturn();

export const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/my/activities' },
    {
      path: '/wecom-return',
      name: 'wecom-return',
      component: () => import('../../features/auth/pages/WecomReturnPage.vue'),
      meta: { title: '企业微信授权', public: true },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('../../features/auth/pages/LoginPage.vue'),
      meta: { title: '登录', public: true },
    },
    ...(__H5__
      ? [
          {
            path: '/password-recovery',
            name: 'password-recovery',
            component: () => import('../../features/auth/pages/PasswordRecoveryPage.vue'),
            meta: { title: '找回密码', public: true },
          },
        ]
      : []),
    {
      path: '/activities',
      name: 'activities',
      component: () => import('../../features/activities/pages/ActivitiesPage.vue'),
      meta: { title: '找活动', tab: 'activities' },
    },
    {
      path: '/activities/:activityId',
      name: 'activity',
      component: () => import('../../features/activities/pages/ActivityDetailPage.vue'),
      meta: { title: '活动详情' },
    },
    {
      path: '/activities/:activityId/register',
      name: 'register',
      component: () => import('../../features/registrations/pages/RegisterPage.vue'),
      meta: { title: '活动报名' },
    },
    {
      path: '/activities/:activityId/register/invitation',
      name: 'register-invitation',
      component: () => import('../../features/registrations/pages/RegisterPage.vue'),
      meta: { title: '接受活动邀请' },
    },
    {
      path: '/my/activities',
      name: 'my-activities',
      component: () => import('../../features/registrations/pages/MyActivitiesPage.vue'),
      meta: { title: '日程', tab: 'my-activities' },
    },
    {
      path: '/activities/:activityId/sessions/:sessionId/attendance',
      name: 'attendance',
      component: () => import('../../features/attendance/pages/AttendancePage.vue'),
      meta: { title: '场次考勤' },
    },
    {
      path: '/my/participation',
      name: 'participation',
      component: () => import('../../features/participation/pages/ParticipationPage.vue'),
      meta: { title: '我的参与记录' },
    },
    {
      path: '/my/certificates',
      name: 'certificates',
      component: () => import('../../features/certificates/pages/CertificatesPage.vue'),
      meta: { title: '我的证书' },
    },
    {
      path: '/my/notices/:noticeId([a-zA-Z0-9_-]{1,64})?',
      name: 'notices',
      component: () => import('../../features/notices/pages/NoticesPage.vue'),
      meta: { title: '通知' },
    },
    {
      path: '/my/contents',
      name: 'contents',
      component: () => import('../../features/contents/pages/ContentsPage.vue'),
      meta: { title: '队内内容' },
    },
    {
      path: '/my/contents/:contentId',
      name: 'content',
      component: () => import('../../features/contents/pages/ContentDetailPage.vue'),
      meta: { title: '内容详情' },
    },
    {
      path: '/my/team-join',
      name: 'team-join',
      component: () => import('../../features/team-join/pages/TeamJoinPage.vue'),
      meta: { title: '入队进度' },
    },
    {
      path: '/my/insurance',
      name: 'insurance',
      component: () => import('../../features/insurance/pages/InsurancePage.vue'),
      meta: { title: '我的保险' },
    },
    {
      path: '/my',
      name: 'account',
      component: () => import('../../features/account/pages/AccountPage.vue'),
      meta: { title: '我的', tab: 'account' },
    },
    {
      path: '/managed/work',
      name: 'ordinary-activity-work',
      component: () => import('../../features/managed/pages/OrdinaryActivityPage.vue'),
      meta: { title: '活动办理', managed: true },
    },
    {
      path: '/managed/activities',
      name: 'managed',
      component: () =>
        getData().managed.listPage
          ? import('../../features/managed/pages/ResponsibleActivitiesPage.vue')
          : import('../../features/managed/pages/ManagedActivitiesPage.vue'),
      meta: { title: '我负责的活动', managed: true },
    },
    {
      path: '/managed/activities/:activityId/registrations',
      name: 'manage-registrations',
      component: () =>
        getData().ordinaryActivities
          ? import('../../features/managed/pages/RegistrationRosterPage.vue')
          : import('../../features/managed/pages/ManagedRegistrationsPage.vue'),
      meta: { title: '报名管理', scope: 'registration' },
    },
    {
      path: '/managed/activities/:activityId/onsite',
      name: 'onsite',
      component: () => import('../../features/managed/pages/OnsitePage.vue'),
      meta: { title: '现场考勤工作台', scope: 'attendance' },
    },
    {
      path: '/managed/activities/:activityId/onsite/people',
      name: 'people',
      component: () => import('../../features/managed/pages/PeoplePage.vue'),
      meta: { title: '人员核验与异常', scope: 'attendance' },
    },
    {
      path: '/system/:reason',
      name: 'system',
      component: () => import('../../shared/components/SystemPage.vue'),
      meta: { title: '访问说明', public: true },
    },
    {
      path: '/privacy',
      name: 'privacy',
      component: () => import('../../shared/components/PrivacyPage.vue'),
      meta: { title: '演示隐私说明', public: true },
    },
    ...(__MOCK__
      ? [
          {
            path: '/dev/components',
            name: 'components',
            component: () => import('../../devtools/ComponentPreview.vue'),
            meta: { title: '本地组件预览', public: true },
          },
        ]
      : []),
    { path: '/:pathMatch(.*)*', redirect: '/system/not-found' },
  ],
  scrollBehavior(to, _from, saved) {
    // 活动列表在恢复筛选对应的分页内容后自行恢复位置。
    if (to.name === 'activities') return false;
    if (saved) return saved;
    return { top: 0 };
  },
});
router.beforeEach(async (to) => {
  if (!__H5__ && !__MOCK__ && to.path !== '/system/not-configured' && to.path !== '/privacy')
    return '/system/not-configured';
  const auth = useAuth();
  if (auth.state !== 'unavailable') await auth.restoreSession();
  if ((to.name === 'login' || to.name === 'password-recovery') && auth.ready)
    return safeTarget(to.query.returnTo);
  if (to.meta.public) return true;
  const returnTo = safeTarget(to.query.returnTo ?? to.path);
  if (auth.state === 'unavailable') return { path: '/system/unavailable', query: { returnTo } };
  if (auth.state === 'blocked') return '/system/blocked';
  if (!auth.ready) return { name: 'login', query: { returnTo: safeTarget(to.path) } };
  try {
    await auth.ensureSession();
  } catch {
    if (useAuth().state === 'unavailable')
      return { path: '/system/unavailable', query: { returnTo } };
    return { name: 'login', query: { returnTo: safeTarget(to.path) } };
  }
  if (to.meta.managed && !auth.member?.managed) return '/system/forbidden';
  if (to.meta.scope) {
    const id = String(to.params.activityId);
    const ports = getData();
    try {
      if (to.meta.scope === 'registration' && ports.ordinaryActivities) {
        if (!auth.member?.managed) return '/system/forbidden';
        await ports.ordinaryActivities.registrationActivity(id);
        return true;
      }
      const scope = await ports.managed.getScope(id);
      if (scope[to.meta.scope as 'registration' | 'attendance'].state !== 'allowed')
        return '/system/forbidden';
    } catch (error) {
      if (to.meta.scope === 'registration' && appError(error).kind === 'forbidden')
        return '/system/forbidden';
      return { path: '/system/unavailable', query: { returnTo } };
    }
  }
  return true;
});
