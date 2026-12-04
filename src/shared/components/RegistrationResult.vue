<script setup lang="ts">
import type { RegistrationResult } from '../../data/models';
import StatusBadge from './StatusBadge.vue';
defineProps<{ result: RegistrationResult; links?: boolean; compact?: boolean }>();
const statuses = {
  pending: '待审核',
  pass: '已通过',
  reject: '已拒绝',
  cancelled: '报名已取消',
  waitlisted: '候补中',
};
const tones = {
  pending: 'pending',
  pass: 'success',
  reject: 'error',
  cancelled: 'neutral',
  waitlisted: 'pending',
} as const;
const names = { confirmed: '场次通过（演示）', waitlisted: '候补中', pending: '待分配' };
</script>
<template>
  <section :class="['registration-result', { panel: !compact }]" aria-label="报名与场次结果">
    <div class="panel-heading result-heading">
      <div>
        <span v-if="compact">报名状态</span>
        <template v-else>
          <span class="section-label">我的报名</span>
          <h2>报名与场次结果</h2>
        </template>
      </div>
      <status-badge
        :tone="
          result.serverStatus
            ? tones[result.serverStatus]
            : result.status === 'cancelled'
              ? 'neutral'
              : 'pending'
        "
        >{{
          result.serverStatus
            ? statuses[result.serverStatus]
            : result.status === 'cancelled'
              ? '报名已取消'
              : '报名已提交（演示）'
        }}</status-badge
      >
    </div>
    <p v-if="!compact && result.serverStatus && !result.sessions.length" class="help">
      报名接口未提供逐场次分配结果。
    </p>
    <div class="result-sessions">
      <div v-for="s in result.sessions" :key="s.id" class="result-session">
        <div class="result-session-main">
          <strong>{{ s.name }}</strong>
          <span class="result-state" :data-result="s.result">{{ names[s.result] }}</span>
          <span class="muted">岗位：{{ s.position ?? '待确认' }}</span>
        </div>
        <router-link
          v-if="
            links &&
            result.status !== 'cancelled' &&
            s.result === 'confirmed' &&
            result.phase !== 'ended'
          "
          :to="{ name: 'attendance', params: { activityId: result.activityId, sessionId: s.id } }"
          class="text-button"
          >进入本场次考勤</router-link
        >
      </div>
    </div>
  </section>
</template>
