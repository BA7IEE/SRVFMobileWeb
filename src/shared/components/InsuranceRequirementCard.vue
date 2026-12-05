<script setup lang="ts">
import type { ActivityInsuranceEligibility } from '../../data/models';
import StatusBadge from './StatusBadge.vue';
const mock = __MOCK__;
defineProps<{
  eligibility?: ActivityInsuranceEligibility;
  activityId: string;
  invitation?: boolean;
}>();
</script>
<template>
  <section class="panel" aria-label="本次活动保险条件">
    <div class="panel-heading">
      <h2>本次活动保险条件</h2>
      <status-badge v-if="eligibility?.required === false">本次活动无需保险</status-badge>
      <status-badge v-else-if="eligibility?.status === 'eligible'" tone="success">
        {{ mock ? '满足演示条件' : '符合本次报名条件' }}
      </status-badge>
      <status-badge v-else-if="eligibility?.status === 'ineligible'" tone="pending">
        请补齐保险资料
      </status-badge>
      <status-badge v-else tone="pending">{{ mock ? '待确认' : '暂时无法核对' }}</status-badge>
    </div>
    <p v-if="mock && eligibility?.explanation" class="muted">{{ eligibility.explanation }}</p>
    <p
      v-if="mock && eligibility?.status === 'eligible' && eligibility.source === 'team'"
      class="muted"
    >
      来自队伍统一保障，无需重复登记自购保险。
    </p>
    <p v-if="!mock && eligibility?.required && eligibility.status === 'ineligible'" class="muted">
      请核对保单是否覆盖本次活动日期。若已由队伍统一投保，请联系负责人核对。
    </p>
    <p
      v-else-if="!mock && eligibility?.required !== false && eligibility?.status !== 'eligible'"
      class="muted"
    >
      请刷新后重新核对；仍无法确认时，请联系活动负责人。
    </p>
    <router-link
      v-if="
        mock ||
        (eligibility?.required &&
          eligibility.status === 'ineligible' &&
          $route?.name !== 'insurance')
      "
      :to="{
        name: 'insurance',
        query: { fromActivity: activityId, ...(invitation ? { registration: 'invitation' } : {}) },
      }"
      class="text-button"
      >{{ mock ? '查看保障与登记资料' : '查看或补充保险资料' }}</router-link
    >
    <p v-if="mock" class="safety-note">演示结论仅用于流程演练，不代表实际承保或理赔。</p>
  </section>
</template>
