import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_TYPE_GROUPS,
  activityTypeLabel,
  isActivityTypeCode,
} from '../../src/shared/activity-types';

describe('官方活动类型字典', () => {
  it('与后端种子一致：9 个父项、31 个子项，code 唯一', () => {
    expect(ACTIVITY_TYPE_GROUPS).toHaveLength(9);
    const codes = ACTIVITY_TYPE_GROUPS.flatMap((g) => [g.code, ...g.children.map((c) => c.code)]);
    expect(codes).toHaveLength(40);
    expect(new Set(codes).size).toBe(40);
  });
  it('展示官方中文名，字典外的码不外露', () => {
    expect(activityTypeLabel('training')).toBe('训练');
    expect(activityTypeLabel('team_training')).toBe('队伍训练');
    expect(activityTypeLabel('external_joint_drill')).toBe('外单位联合演练');
    expect(activityTypeLabel('hiking')).toBeUndefined();
    expect(activityTypeLabel('')).toBeUndefined();
    expect(isActivityTypeCode('hiking')).toBe(false);
    expect(isActivityTypeCode('培训')).toBe(false);
    expect(isActivityTypeCode('rescue_mission')).toBe(true);
  });
});
