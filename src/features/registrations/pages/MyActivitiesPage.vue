<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Button as VanButton } from 'vant';
import { getData } from '../../../data';
import { useResource } from '../../../shared/composables/resource';
import RegistrationResult from '../../../shared/components/RegistrationResult.vue';
import PageState from '../../../shared/components/PageState.vue';
import StatusBadge from '../../../shared/components/StatusBadge.vue';
import ActivityFeedbackPanel from '../../activities/components/ActivityFeedbackPanel.vue';
const view = ref('recent');
const phaseLabels = {
  published: '已发布',
  open: '报名阶段',
  closed: '报名已截止',
  ended: '已结束',
  cancelled: '活动已取消',
};
function phaseLabel(status: string | undefined, phase: keyof typeof phaseLabels) {
  if (status === 'completed') return '已完成';
  if (status === 'cancelled') return '活动已取消';
  return phaseLabels[phase];
}
const { data, loading, error, load } = useResource(() => getData().registrations.getMyActivities());
const shown = computed(
  () => data.value?.filter((r) => view.value === 'all' || r.phase !== 'ended') ?? [],
);
onMounted(() => void load());
</script>
<template>
  <div class="page">
    <div class="list-head">
      <h1>我的活动</h1>
    </div>
    <div class="pill-filter" aria-label="显示范围">
      <button :aria-pressed="view === 'recent'" @click="view = 'recent'">近期</button
      ><button :aria-pressed="view === 'all'" @click="view = 'all'">全部</button>
    </div>
    <page-state
      :loading="loading"
      :error="error"
      :empty="!shown.length"
      :empty-text="view === 'recent' ? '近期没有报名的活动' : '还没有报名记录'"
      :empty-hint="
        view === 'recent' && data?.length
          ? '已结束的活动在「全部」里。'
          : '在活动目录里找到合适的活动后报名。'
      "
      empty-icon="calendar-o"
      @retry="load"
      ><template #empty
        ><van-button plain to="/activities" class="empty-action">去看看活动</van-button></template
      >
      <div v-for="r in shown" :key="r.id" class="stack my-activity">
        <div class="panel-heading">
          <router-link :to="{ name: 'activity', params: { activityId: r.activityId } }"
            ><h2>{{ r.title }}</h2></router-link
          ><status-badge>{{ phaseLabel(r.activityStatusCode, r.phase) }}</status-badge>
        </div>
        <registration-result :result="r" links />
        <activity-feedback-panel :activity-id="r.activityId" /></div
    ></page-state>
    <p class="safety-note">
      这里只列出你报名过的活动，不是完整的出勤记录。现场临时参加的活动，请到<router-link
        to="/my/participation"
        >参与记录</router-link
      >查看。
    </p>
  </div>
</template>
