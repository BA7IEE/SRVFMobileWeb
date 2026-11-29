<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { Button as VanButton, Icon as VanIcon, showConfirmDialog, showDialog } from 'vant';
import { getData } from '../../../data';
import { useAuth } from '../../auth/store';
import { useResource } from '../../../shared/composables/resource';
import PageState from '../../../shared/components/PageState.vue';
import InsuranceRequirementCard from '../../../shared/components/InsuranceRequirementCard.vue';
import RegistrationResult from '../../../shared/components/RegistrationResult.vue';
import StatusBadge from '../../../shared/components/StatusBadge.vue';
import { beijing } from '../../../shared/time';
import { appError } from '../../../shared/errors';
import { activityTypeLabel } from '../../../shared/activity-types';
const id = String(useRoute().params.activityId);
const auth = useAuth();
const h5 = __H5__;
let active = true;
onUnmounted(() => {
  active = false;
});
const actionError = ref('');
const pending = ref(false);
const { data, loading, error, load } = useResource(async () => {
  const [activity, result, insurance] = await Promise.all([
    getData().activities.getDetail(id),
    getData().activities.getMyParticipationContext(id),
    getData().insurance.getEligibilityForActivity(id),
  ]);
  return { activity, result, insurance };
});
onMounted(() => void load());
const phaseText = {
  published: '已发布',
  open: '开放报名',
  closed: '报名截止',
  ended: '已结束',
  cancelled: '已取消',
};
const finished = computed(
  () =>
    data.value?.activity.phase === 'ended' ||
    data.value?.activity.phase === 'cancelled' ||
    data.value?.activity.historical === true,
);
async function cancel() {
  if (pending.value) return;
  pending.value = true;
  actionError.value = '';
  const epoch = auth.epoch;
  try {
    await showConfirmDialog({
      title: '取消本次报名',
      message: __H5__
        ? '取消后仍保留历史结果。请核对活动与场次，确定取消本次报名？'
        : '取消后仍保留历史结果。请核对活动与场次，确定取消本次演示报名？',
    });
  } catch {
    pending.value = false;
    return;
  }
  if (!active || !auth.ready || auth.epoch !== epoch) {
    pending.value = false;
    return;
  }
  try {
    await getData().registrations.cancel(id);
    if (!active || auth.epoch !== epoch) return;
    await load();
  } catch (e) {
    if (!active || auth.epoch !== epoch) return;
    actionError.value = appError(e).message;
  } finally {
    pending.value = false;
  }
}
function share() {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '/activities/' + encodeURIComponent(id);
  void showDialog({ title: '活动链接', message: url.toString() });
}
</script>
<template>
  <div class="page">
    <page-state :loading="loading" :error="error" :skeleton-rows="3" @retry="load"
      ><template v-if="data">
        <section class="detail-hero" aria-labelledby="activity-detail-title">
          <div class="detail-kicker">
            <span class="detail-type"
              >{{ activityTypeLabel(data.activity.type)
              }}<template v-if="data.activity.invitation"
                >{{ activityTypeLabel(data.activity.type) ? ' · ' : '' }}受邀可见</template
              ></span
            ><status-badge :tone="data.activity.phase === 'open' ? 'success' : 'neutral'">{{
              phaseText[data.activity.phase]
            }}</status-badge>
          </div>
          <h1 id="activity-detail-title">{{ data.activity.title }}</h1>
          <p v-if="data.activity.summary" class="hero-summary">{{ data.activity.summary }}</p>
          <dl class="hero-facts">
            <div>
              <dt>时间</dt>
              <dd>{{ beijing(data.activity.startAt) }} 至 {{ beijing(data.activity.endAt) }}</dd>
            </div>
            <div>
              <dt>地点</dt>
              <dd>{{ data.activity.location }}</dd>
            </div>
          </dl>
        </section>
        <p v-if="data.activity.historical" class="notice">
          活动已结束，这里只显示与你相关的部分信息。活动结束后，参与时长和贡献仍需负责人认定。
        </p>
        <registration-result
          v-if="data.result"
          class="registration-relation"
          :result="data.result"
          links
        />
        <section class="panel schedule-panel" aria-labelledby="schedule-title">
          <h2 id="schedule-title">场次与岗位</h2>
          <div v-for="s in data.activity.sessions" :key="s.id" class="session-row">
            <h3>{{ s.name }}</h3>
            <p class="muted session-time">{{ beijing(s.startAt) }} 至 {{ beijing(s.endAt) }}</p>
            <router-link
              v-if="
                h5 &&
                data.result?.status === 'submitted' &&
                data.result.serverStatus !== 'reject' &&
                !data.activity.historical
              "
              :to="{ name: 'attendance', params: { activityId: id, sessionId: s.id } }"
              class="text-button"
              >查看本场次考勤</router-link
            >
            <p v-if="s.location" class="muted">集合地点：{{ s.location }}</p>
            <p class="session-positions">
              {{
                s.positions.length ? s.positions.map((x) => x.name).join('、') : '本场次不分岗位'
              }}
            </p>
          </div>
        </section>
        <insurance-requirement-card :eligibility="data.insurance" :activity-id="id" />
        <section class="panel requirements-panel" aria-labelledby="requirements-title">
          <h2 id="requirements-title">参与要求</h2>
          <p v-if="data.activity.description" class="long-text">{{ data.activity.description }}</p>
          <p v-else class="muted">负责人暂未填写参与要求。</p>
          <button class="text-button" @click="share">获取活动链接</button>
        </section>
        <div class="action-bar detail-actions">
          <p v-if="actionError" class="error action-hint" role="alert">{{ actionError }}</p>
          <template v-if="data.result?.status === 'submitted'"
            ><van-button type="primary" to="/my/activities">查看我的活动</van-button
            ><van-button
              v-if="data.result.canEdit"
              :to="{ name: 'register', params: { activityId: id } }"
              >修改报名</van-button
            ><button
              v-if="data.result.canCancel"
              class="text-button danger-button"
              :disabled="pending"
              @click="cancel"
            >
              {{ pending ? '正在取消…' : '取消报名' }}
            </button></template
          ><template v-else-if="finished"
            ><div class="action-state" role="status">
              <van-icon name="clock-o" aria-hidden="true" />
              <div>
                <strong>{{
                  data.activity.phase === 'cancelled' ? '活动已取消' : '活动已结束'
                }}</strong>
                <p>不再接受报名。现场临时参加的记录，可在参与记录里查看。</p>
              </div>
            </div>
            <van-button plain to="/my/participation">查看我的参与记录</van-button></template
          ><template v-else-if="data.activity.registration.state !== 'allowed'"
            ><div class="action-state" role="status">
              <van-icon name="info-o" aria-hidden="true" />
              <div>
                <strong>暂不能报名</strong>
                <p>{{ data.activity.registration.reason }}</p>
              </div>
            </div></template
          ><template v-else-if="data.insurance.status !== 'eligible'"
            ><p class="notice action-hint">报名前需要先满足上方的保险条件。</p>
            <van-button type="primary" :to="{ name: 'insurance', query: { fromActivity: id } }"
              >处理保险条件</van-button
            ></template
          ><van-button
            v-else
            type="primary"
            class="signal-action"
            :to="{ name: 'register', params: { activityId: id } }"
            >报名参加</van-button
          >
        </div>
      </template></page-state
    >
  </div>
</template>
