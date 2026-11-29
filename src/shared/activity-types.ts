// 官方活动类型字典 activity_type（9 父项 + 31 子项，二级树）。
// 来源：BA7IEE/srvf-nest-api@badc8c556 prisma/seed.ts seedActivityTypeHierarchy。
// code 为长期契约；App 面暂无字典读接口，此处只做展示映射与筛选选项，不新增或改写类型码。
// 目录接口 GET /api/app/v1/activities?type= 按 activityTypeCode 精确匹配，选父项不会包含子项。
type ActivityTypeGroup = {
  code: string;
  label: string;
  children: { code: string; label: string }[];
};

export const ACTIVITY_TYPE_GROUPS: readonly ActivityTypeGroup[] = [
  {
    code: 'rescue',
    label: '救援',
    children: [
      { code: 'rescue_mission', label: '救援' },
      { code: 'disaster_relief', label: '救灾' },
      { code: 'assistance', label: '救助' },
      { code: 'assembled_no_action', label: '集结未行动' },
    ],
  },
  {
    code: 'support',
    label: '保障',
    children: [
      { code: 'event_support', label: '赛事保障' },
      { code: 'team_activity_support', label: '队伍活动保障' },
    ],
  },
  {
    code: 'outreach',
    label: '外展活动',
    children: [
      { code: 'external_lecture', label: '对外讲座' },
      { code: 'external_promotion_federation', label: '对外宣导(联合会)' },
      { code: 'external_training', label: '对外培训' },
      { code: 'external_promotion_department', label: '对外宣导(部门)' },
    ],
  },
  {
    code: 'training',
    label: '训练',
    children: [
      { code: 'team_training', label: '队伍训练' },
      { code: 'external_course', label: '外部培训' },
      { code: 'no_contribution_training', label: '无贡献值训练' },
    ],
  },
  {
    code: 'exchange',
    label: '交流',
    children: [
      { code: 'competition_exchange', label: '赛事比武交流' },
      { code: 'key_meeting', label: '重要会议' },
    ],
  },
  {
    code: 'joint_drill',
    label: '联合演练',
    children: [
      { code: 'external_joint_drill', label: '外单位联合演练' },
      { code: 'internal_multi_dept_drill', label: '内部三个部门以上联合演练' },
    ],
  },
  {
    code: 'duty_rotation',
    label: '轮值',
    children: [
      { code: 'futian_ustation', label: '福田 u 站' },
      { code: 'wutongshan_duty', label: '梧桐山轮值' },
      { code: 'icc_duty', label: 'ICC轮值、无人机小组轮值' },
      { code: 'helicopter_duty', label: '直升机轮值' },
      { code: 'department_duty', label: '部门轮值' },
    ],
  },
  {
    code: 'logistics',
    label: '物资',
    children: [
      { code: 'daily_supplies', label: '日常物资' },
      { code: 'event_support_supplies', label: '赛事保障物资' },
      { code: 'rescue_relief_supplies', label: '救援救灾物资' },
    ],
  },
  {
    code: 'other',
    label: '其他',
    children: [
      { code: 'interview', label: '采访' },
      { code: 'general_meeting', label: '一般会议' },
      { code: 'psychological_assessment', label: '心理评估' },
      { code: 'department_team_building', label: '部门团建' },
      { code: 'transportation', label: '交通类' },
      { code: 'special_social_service', label: '特殊社会服务' },
    ],
  },
];

const labels = new Map<string, string>(
  ACTIVITY_TYPE_GROUPS.flatMap((g) => [
    [g.code, g.label] as const,
    ...g.children.map((c) => [c.code, c.label] as const),
  ]),
);

/** 官方中文名；字典外的码返回 undefined，界面不显示原始码。 */
export function activityTypeLabel(code: string | null | undefined) {
  return code ? labels.get(code) : undefined;
}
export function isActivityTypeCode(code: unknown): code is string {
  return typeof code === 'string' && labels.has(code);
}
