// 正式构建只使用 OFFICIAL；演示文案写在 `__MOCK__ ? … : …` 字面量里，非 mock 构建会把它整段裁掉。
export const OFFICIAL_INSURANCE_COPY = {
  eligible: '已满足',
  note: '',
};
export const INSURANCE_COPY = __MOCK__
  ? {
      eligible: '满足演示条件',
      note: '演示结论仅用于流程演练，不代表实际承保或理赔。',
    }
  : OFFICIAL_INSURANCE_COPY;
