<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, onBeforeRouteLeave } from 'vue-router';
import { Button as VanButton, Form as VanForm, showConfirmDialog } from 'vant';
import { getData } from '../../../data';
import { useAuth } from '../../auth/store';
import { useResource } from '../../../shared/composables/resource';
import type { InsuranceInput, SelfInsurance } from '../../../data/models';
import { insuranceErrors } from '../../../shared/validation';
import { appError } from '../../../shared/errors';
import PageState from '../../../shared/components/PageState.vue';
import StatusBadge from '../../../shared/components/StatusBadge.vue';
import InsuranceRequirementCard from '../../../shared/components/InsuranceRequirementCard.vue';
const route = useRoute();
const auth = useAuth();
const copy = __H5__
  ? { teamEmpty: '', teamBadge: '团队保障', policy: '保单号', save: '保存资料', warn: '' }
  : {
      teamEmpty: '当前演示读面暂无本人统保记录。',
      teamBadge: '团队保障（演示）',
      policy: '演示保单',
      save: '保存资料（演示）',
      warn: '请勿填写真实保单。',
    };
const actorId = auth.member?.id;
const activityId =
  typeof route.query.fromActivity === 'string' && /^[a-zA-Z0-9_-]+$/.test(route.query.fromActivity)
    ? route.query.fromActivity
    : undefined;
const { data, loading, error, load } = useResource(async () => ({
  overview: await getData().insurance.getMyOverview(),
  eligibility: activityId
    ? await getData().insurance.getEligibilityForActivity(activityId)
    : undefined,
}));
const editing = ref(false);
const existing = ref<SelfInsurance>();
const form = ref<InsuranceInput>({ insurer: '', policy: '', start: null, end: '' });
const errors = ref<Record<string, string>>({});
const message = ref('');
const busy = ref(false);
const conflict = ref(false);
const unresolved = ref(false);
let original = '';
let active = true;
onUnmounted(() => {
  active = false;
});
const dirty = computed(() => editing.value && JSON.stringify(form.value) !== original);
onMounted(() => void load());
async function edit(record?: SelfInsurance) {
  if (busy.value) return;
  existing.value = record;
  form.value = record
    ? { insurer: record.insurer, policy: record.policy, start: record.start, end: record.end }
    : { insurer: '', policy: '', start: null, end: '' };
  original = JSON.stringify(form.value);
  errors.value = {};
  message.value = '';
  conflict.value = false;
  unresolved.value = false;
  editing.value = true;
  await nextTick();
  focusField('insurer');
}
function focusField(key: string) {
  if (!active) return;
  const input = document.getElementById('insurance-' + key);
  input?.scrollIntoView({ block: 'center' });
  input?.focus({ preventScroll: true });
}
async function close() {
  if (busy.value) return;
  if (dirty.value)
    try {
      await showConfirmDialog({
        title: '放弃未保存资料？',
        message: '保单内容不会持久保存，关闭后需重新填写。',
      });
    } catch {
      return;
    }
  editing.value = false;
}
async function save() {
  if (busy.value || conflict.value || unresolved.value) return;
  errors.value = insuranceErrors(form.value);
  if (Object.keys(errors.value).length) {
    await nextTick();
    focusField(Object.keys(errors.value)[0]!);
    return;
  }
  busy.value = true;
  message.value = '';
  try {
    const input = {
      ...form.value,
      insurer: form.value.insurer.trim(),
      policy: form.value.policy.trim(),
      start: form.value.start || null,
    };
    if (existing.value)
      await getData().insurance.updateSelf(existing.value.id, input, existing.value.version);
    else await getData().insurance.createSelf(input);
    if (!active) return;
    editing.value = false;
    await load();
    message.value = __H5__ ? '保险资料已保存。' : '保险资料已登记（演示），等待审核。';
  } catch (e) {
    if (!active) return;
    const err = appError(e);
    message.value = err.message;
    if (err.fieldErrors) {
      const fields = new Set(['insurer', 'policy', 'start', 'end']);
      errors.value = Object.fromEntries(
        Object.entries(err.fieldErrors).filter(
          ([key, message]) => fields.has(key) && typeof message === 'string' && message.length > 0,
        ),
      );
      if (Object.keys(errors.value).length) {
        await nextTick();
        focusField(Object.keys(errors.value)[0]!);
      }
    }
    conflict.value = err.kind === 'conflict';
    unresolved.value = err.kind === 'result-unknown';
  } finally {
    busy.value = false;
  }
}
async function refreshConflict() {
  if (busy.value) return;
  busy.value = true;
  try {
    await load();
    if (error.value) return;
    const current = data.value?.overview.self.find((r) => r.id === existing.value?.id);
    if (!current) {
      message.value = '原登记已不存在，请关闭编辑并核对当前列表。原输入尚未提交。';
      return;
    }
    existing.value = current;
    conflict.value = false;
    message.value = '已读取当前版本，原输入已保留。请对照列表重新核对后保存。';
  } finally {
    busy.value = false;
  }
}
async function remove(record: SelfInsurance) {
  if (busy.value) return;
  try {
    await showConfirmDialog({
      title: '删除自购保险登记？',
      message: __H5__
        ? '删除可能影响活动报名资格，确定删除这条登记？'
        : '删除可能影响本活动报名条件，确定删除这条演示记录？',
    });
  } catch {
    return;
  }
  if (!active || !auth.ready || auth.member?.id !== actorId) return;
  busy.value = true;
  try {
    await getData().insurance.deleteSelf(record.id, record.version);
    await load();
  } catch (e) {
    message.value = appError(e).message;
  } finally {
    busy.value = false;
  }
}
onBeforeRouteLeave(async () => {
  if (!auth.ready) return true;
  if (!dirty.value) return true;
  try {
    await showConfirmDialog({
      title: '离开未保存资料？',
      message: '保单号只保留在内存中，离开后将清除。',
    });
    return true;
  } catch {
    return false;
  }
});
const labels = {
  pending: '待审核',
  verified: __H5__ ? '已审核' : '已审核（演示）',
  rejected: '审核未通过',
};
</script>
<template>
  <div class="page">
    <h1 class="visually-hidden">我的保险</h1>
    <p class="page-lead">
      队伍统保和你自己登记的保险分开显示。能否报名某个活动，以活动页的保险条件为准。
    </p>
    <p class="notice">
      {{ copy.warn }}登记后还要等审核，登记了不等于已通过。这里不能买保险，也不会自动投保。
    </p>
    <page-state :loading="loading" :error="error" @retry="load"
      ><template v-if="data">
        <insurance-requirement-card
          v-if="activityId"
          :eligibility="data.eligibility"
          :activity-id="activityId"
        />
        <section class="panel">
          <h2>队伍统一保险</h2>
          <p v-if="data.overview.team === null" class="muted">
            暂时查不到你的队伍统保情况，如有疑问请联系管理员。
          </p>
          <p v-else-if="!data.overview.team.length" class="muted">{{ copy.teamEmpty }}</p>
          <div v-for="(t, index) in data.overview.team" :key="index" class="insurance-record">
            <h3>{{ t.name }}</h3>
            <status-badge tone="success">{{ copy.teamBadge }}</status-badge>
            <p class="insurance-dates">{{ t.start }} 至 {{ t.end }}</p>
          </div>
        </section>
        <section class="panel">
          <div class="panel-heading">
            <h2>本人登记的自购保险</h2>
            <button
              class="text-button"
              :disabled="busy || data.overview.unresolvedCreate"
              @click="edit()"
            >
              新增登记
            </button>
          </div>
          <p v-if="data.overview.unresolvedCreate" role="alert" class="notice">
            上次登记结果待核实，原始资料未保留。请联系负责人核对，不能重复新建登记。
          </p>
          <p v-if="!data.overview.self.length" class="muted">
            还没有登记自购保险。没登记自购，不代表没有队伍统保。
          </p>
          <div v-for="record in data.overview.self" :key="record.id" class="insurance-record">
            <h3>{{ record.insurer }}</h3>
            <status-badge :tone="record.review === 'verified' ? 'success' : 'pending'">{{
              labels[record.review]
            }}</status-badge>
            <p class="long-text">{{ copy.policy }}：{{ record.policy }}</p>
            <p class="insurance-dates">{{ record.start ?? '起保日未提供' }} 至 {{ record.end }}</p>
            <div class="row">
              <button class="text-button" :disabled="busy" @click="edit(record)">修改资料</button
              ><button class="text-button danger-button" :disabled="busy" @click="remove(record)">
                删除登记
              </button>
            </div>
            <hr class="separator" />
          </div>
        </section>
        <van-form v-if="editing" class="panel" novalidate :show-error-message="false" @submit="save"
          ><div class="panel-heading">
            <h2>{{ existing ? '修改自购保险' : '新增自购保险' }}</h2>
            <button type="button" class="text-button" :disabled="busy" @click="close">关闭</button>
          </div>
          <p class="help">修改已审核资料将重新进入待审核。</p>
          <div
            v-for="field in [
              { key: 'insurer', label: '保险公司', type: 'text' },
              { key: 'policy', label: '保单号', type: 'text' },
              { key: 'start', label: '起保日期（可不填）', type: 'date' },
              { key: 'end', label: '到期日期', type: 'date' },
            ] as const"
            :key="field.key"
            class="field"
          >
            <label :for="'insurance-' + field.key">{{ field.label }}</label><input
              :id="'insurance-' + field.key"
              v-model="form[field.key]"
              :type="field.type"
              :aria-invalid="Boolean(errors[field.key])"
              :aria-describedby="errors[field.key] ? 'insurance-error-' + field.key : undefined"
              autocomplete="off"
            />
            <p
              v-if="errors[field.key]"
              :id="'insurance-error-' + field.key"
              role="alert"
              class="field-error"
            >
              {{ errors[field.key] }}
            </p>
          </div>
          <p v-if="message" role="alert" class="error">{{ message }}</p>
          <van-button
            v-if="conflict"
            plain
            :loading="busy"
            :disabled="busy"
            @click="refreshConflict"
            >刷新当前资料并核对</van-button
          ><van-button
            v-else-if="unresolved"
            plain
            @click="
              editing = false;
              load();
            "
            >返回列表查证登记</van-button
          ><van-button
            type="primary"
            native-type="submit"
            :loading="busy"
            :disabled="busy || conflict || unresolved"
            >{{ copy.save }}</van-button
          ></van-form
        >
        <p v-if="message && !editing" role="status" class="notice">{{ message }}</p>
        <router-link
          v-if="activityId && !editing"
          :to="{ name: 'register', params: { activityId } }"
          class="text-button"
          >返回原活动报名并重新核对资格</router-link
        >
      </template></page-state
    >
  </div>
</template>
