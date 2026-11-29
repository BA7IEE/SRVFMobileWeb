import { describe, expect, it } from 'vitest';
import { OFFICIAL_INSURANCE_COPY } from '../../src/shared/copy/insurance';

describe('正式构建文案', () => {
  it('保险条件卡的正式文案不含演示用语', () => {
    for (const value of Object.values(OFFICIAL_INSURANCE_COPY))
      expect(value).not.toMatch(/演示|演练/);
    expect(OFFICIAL_INSURANCE_COPY.eligible).toBe('已满足');
    expect(OFFICIAL_INSURANCE_COPY.note).toBe('');
  });
});
