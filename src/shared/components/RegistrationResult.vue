<script setup lang="ts">
import type { RegistrationResult } from '../../data/models';
import StatusBadge from './StatusBadge.vue';
defineProps<{ result: RegistrationResult; links?: boolean }>();
const statuses = {
  pending: '待审核',
  pass: '已通过',
  reject: '已拒绝',
  cancelled: '报名已取消',
  waitlisted: '候补中',
};
const names = {
  confirmed: __MOCK__ ? '场次通过（演示）' : '场次通过',
  waitlisted: '候补中',
  pending: '待分配',
};
const submittedLabel = __MOCK__ ? '报名已提交（演示）' : '报名已提交';
</script>
<template>
  <section class="panel registration-result">
    <div class="panel-heading result-heading">
      <h2>我的报名</h2>
      <status-badge :tone="result.status === 'cancelled' ? 'neutral' : 'pending'">{{
        result.serverStatus
          ? statuses[result.serverStatus]
          : result.status === 'cancelled'
            ? '报名已取消'
            : submittedLabel
      }}</status-badge>
    </div>
    <p v-if="result.serverStatus && !result.sessions.length" class="help">
      逐场次的安排暂不在这里显示，请留意负责人通知。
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
