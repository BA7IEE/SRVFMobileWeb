<script setup lang="ts">
import type { RegistrationResult } from '../../data/models';
import StatusBadge from './StatusBadge.vue';
const props = defineProps<{
  result: RegistrationResult;
  activitySessions?: readonly { id: string; name: string; startAt?: string; endAt?: string }[];
  attendanceTime?: number;
  links?: boolean;
  compact?: boolean;
  showEmpty?: boolean;
}>();
function activeSession(id: string) {
  const session = props.activitySessions?.find((s) => s.id === id);
  const now = props.attendanceTime;
  return (
    now !== undefined &&
    session?.startAt &&
    session.endAt &&
    Date.parse(session.startAt) <= now &&
    now < Date.parse(session.endAt)
  );
}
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
const sessionStatuses = { allocated: '已录取', waitlisted: '候补中', unallocated: '未分配' };
const sessionTones = {
  allocated: 'success',
  waitlisted: 'pending',
  unallocated: 'neutral',
} as const;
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
    <p
      v-if="(!compact || showEmpty) && result.serverStatus && !result.sessionResults?.length"
      class="help"
    >
      {{
        result.sessionResultsUnavailable
          ? '暂时无法读取逐场次分配结果，请稍后刷新。'
          : result.sessionResults
            ? '暂无逐场次分配结果。'
            : '报名接口未提供逐场次分配结果。'
      }}
    </p>
    <div class="result-sessions">
      <div v-for="s in result.sessionResults" :key="s.sessionId" class="result-session">
        <div class="result-session-main">
          <strong>{{
            activitySessions?.find((session) => session.id === s.sessionId)?.name ??
            '场次名称未提供'
          }}</strong>
          <status-badge :tone="sessionTones[s.statusCode]">{{
            sessionStatuses[s.statusCode]
          }}</status-badge>
        </div>
        <router-link
          v-if="
            links &&
            result.serverStatus === 'pass' &&
            s.statusCode === 'allocated' &&
            activeSession(s.sessionId)
          "
          :to="{
            name: 'attendance',
            params: { activityId: result.activityId, sessionId: s.sessionId },
          }"
          class="text-button"
          >进入本场次考勤</router-link
        >
      </div>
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
