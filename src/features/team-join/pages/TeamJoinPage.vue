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
  if (!home) throw fail('not-configured', '当前客户端未接通入队进度');
  return home.getTeamJoin();
});
onMounted(() => void load());
</script>
<template>
  <div class="page">
    <h1 class="visually-hidden">入队进度</h1>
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
      </section>
      <section v-else class="panel empty-state">
        <h2>目前没有进行中的入队申请</h2>
        <p class="muted">入队申请要在本轮开放时由部门办理，这里暂时不能发起。</p>
      </section>
    </page-state>
  </div>
</template>
