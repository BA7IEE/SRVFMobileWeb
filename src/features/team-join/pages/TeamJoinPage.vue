<script setup lang="ts">
import { onMounted } from 'vue';
import { getData } from '../../../data';
import { fail } from '../../../shared/errors';
import { teamJoinStatusLabel } from '../../../shared/labels';
import { useResource } from '../../../shared/composables/resource';
import PageState from '../../../shared/components/PageState.vue';
import StatusBadge from '../../../shared/components/StatusBadge.vue';
const { data, loading, error, load } = useResource(async () => {
  const home = getData().memberHome;
  if (!home) throw fail('not-configured', '暂时无法查看入队进度，请稍后重试。');
  return home.getTeamJoin();
});
onMounted(() => void load());
</script>
<template>
  <div class="page">
    <div class="page-intro">
      <h1>入队进度</h1>
    </div>
    <page-state :loading="loading" :error="error" @retry="load">
      <section v-if="data" class="panel">
        <div class="panel-heading">
          <h2>{{ data.cycleName }}</h2>
          <status-badge>{{ teamJoinStatusLabel(data.status) }}</status-badge>
        </div>
        <p>{{ data.year }} 年入队轮</p>
        <p>贡献值：{{ data.points }}（{{ data.pointsMet ? '已达到 5 分' : '尚未达到 5 分' }}）</p>
        <p>通用门槛：{{ data.gatesMet ? '已满足' : '尚未全部满足' }}</p>
        <ul>
          <li v-for="(gate, index) in data.gates" :key="index">
            {{ gate.professional ? '专业队 · ' : '' }}{{ gate.label }}：{{
              gate.satisfied ? '已满足' : '未满足'
            }}
          </li>
        </ul>
        <p v-if="data.status === 'joining'" class="muted">
          请核对上方尚未满足的条件；如不清楚如何完成，请联系队伍负责人。
        </p>
        <p v-else-if="data.status === 'pending_evaluation'" class="muted">
          请等待评估结果，无需重复申请。
        </p>
        <p v-else-if="data.status === 'approved'" class="muted">
          请联系队伍负责人确认后续入队安排。
        </p>
        <p v-else-if="data.status === 'rejected'" class="muted">
          如需了解未通过原因或能否再次申请，请联系队伍负责人。
        </p>
      </section>
      <section v-else class="panel empty-state">
        <h2>当前没有在途入队申请</h2>
        <p class="muted">
          这里暂不能发起入队申请。如需申请，请联系队伍负责人确认开放部门和办理方式。
        </p>
      </section>
    </page-state>
  </div>
</template>
