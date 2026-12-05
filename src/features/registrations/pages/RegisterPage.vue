<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import { useRoute, onBeforeRouteLeave } from 'vue-router';
import { Button as VanButton, Form as VanForm, showConfirmDialog } from 'vant';
import { getData } from '../../../data';
import { useAuth } from '../../auth/store';
import { useResource } from '../../../shared/composables/resource';
import type {
  ActivityDetail,
  Preferences,
  RegistrationFormDefinition,
  RegistrationResult as Result,
} from '../../../data/models';
import { questionError, preferenceError, safeField } from '../../../shared/validation';
import { qualificationAllowsSelection, qualificationMessage } from '../../../shared/qualification';
import {
  appError,
  RegistrationFormVersionError,
  RegistrationUploadError,
} from '../../../shared/errors';
import { beijing } from '../../../shared/time';
import { registrationWindowMessage } from '../../../shared/registration-window';
import { getDraft, saveDraft, clearDraft } from '../drafts';
import PageState from '../../../shared/components/PageState.vue';
import DynamicQuestions from '../../../shared/components/DynamicQuestions.vue';
import SessionPositionSelector from '../../../shared/components/SessionPositionSelector.vue';
import InsuranceRequirementCard from '../../../shared/components/InsuranceRequirementCard.vue';
import RegistrationResult from '../../../shared/components/RegistrationResult.vue';
const mock = __MOCK__;
const auth = useAuth();
const route = useRoute();
const id = String(route.params.activityId);
const acceptingInvite = route.name === 'register-invitation';
const actorId = auth.member?.id;
let formLoad = 0;
let active = true;
const answers = ref<Record<string, unknown>>({});
const preferences = ref<Preferences>([]);
const errors = ref<Record<string, string>>({});
const errorMessage = ref('');
const retryUpload = ref(false);
const rejectedForm = shallowRef<RegistrationFormDefinition>();
const busy = ref(false);
const unknown = ref(false);
const result = ref<Result>();
const dirty = ref(false);
const key = ref(crypto.randomUUID());
let draftKey = '';
let baseline = '';
function registrationBlock(activity: ActivityDetail) {
  if (activity.registration.state !== 'allowed') return activity.registration.reason;
  if (__H5__) {
    const closed = registrationWindowMessage(activity.registrationDeadline, activity.endAt);
    if (closed) return closed;
    if (acceptingInvite) {
      if (!activity.registrationInvite)
        return activity.registrationInviteReason ?? '当前邀请已不可用，请返回活动详情。';
      if (Date.parse(activity.registrationInvite.expiresAt) <= Date.now())
        return '邀请已过期，请刷新活动详情或联系负责人。';
    } else if (!activity.publicRegistrationOpen) {
      return '本活动未开放普通报名，请返回活动详情。';
    }
  }
}
const { data, loading, error, load } = useResource(async () => {
  const generation = ++formLoad;
  const [activity, fullForm, insurance, existing] = await Promise.all([
    getData().activities.getDetail(id),
    getData().registrations.getForm(id),
    getData().insurance.getEligibilityForActivity(id),
    getData().registrations.getResult(id),
  ]);
  const invite = acceptingInvite ? activity.registrationInvite : undefined;
  const form = invite?.sessionId
    ? {
        ...fullForm,
        sessions: fullForm.sessions
          .filter(
            (session) =>
              session.id === invite.sessionId &&
              (!invite.positionId || session.positions.some((row) => row.id === invite.positionId)),
          )
          .map((session) => ({
            ...session,
            positions: invite.positionId
              ? session.positions.filter((row) => row.id === invite.positionId)
              : session.positions,
          })),
      }
    : fullForm;
  if (generation !== formLoad) return { activity, form, insurance, existing };
  if (existing?.status === 'submitted') result.value = existing;
  const previous = rejectedForm.value;
  if (previous) {
    if (previous.version === form.version) {
      errorMessage.value = '暂未读到新的报名表，请稍后刷新定义并核对。';
      return { activity, form, insurance, existing };
    }
    // Only carry an answer across versions when the same question still accepts it.
    answers.value = Object.fromEntries(
      form.questions
        .filter((q) => {
          const old = previous.questions.find((item) => item.code === q.code);
          return (
            JSON.stringify(old) === JSON.stringify(q) &&
            Object.hasOwn(answers.value, q.code) &&
            !questionError(q, answers.value[q.code])
          );
        })
        .map((q) => [q.code, answers.value[q.code]]),
    );
    preferences.value = preferences.value.filter((p) => {
      const old = previous.sessions.find((s) => s.id === p.sessionId);
      const current = form.sessions.find((s) => s.id === p.sessionId);
      return (
        current &&
        JSON.stringify(old) === JSON.stringify(current) &&
        !preferenceError([p], [current])
      );
    });
    rejectedForm.value = undefined;
    key.value = crypto.randomUUID();
    errors.value = {};
    errorMessage.value = '已获取当前定义，请核对题目与场次后再次确认。';
  }
  draftKey = `${actorId}:${id}:${form.version}${invite ? ':' + invite.id : ''}`;
  if (previous) {
    saveDraft(draftKey, { answers: answers.value, preferences: preferences.value });
  } else {
    const draft = getDraft(draftKey);
    answers.value = draft.answers;
    preferences.value = draft.preferences;
  }
  baseline = JSON.stringify({ answers: answers.value, preferences: preferences.value });
  dirty.value = false;
  return { activity, form, insurance, existing };
});
onMounted(() => void load());
const unavailable = computed(() => {
  if (!data.value) return;
  const { activity, form } = data.value;
  return (
    registrationBlock(activity) ??
    (acceptingInvite && activity.registrationInvite?.sessionId && form.sessions.length !== 1
      ? '邀请指定的场次或岗位已变化，请返回活动详情。'
      : undefined)
  );
});
const canSubmit = computed(
  () =>
    data.value !== undefined &&
    !unavailable.value &&
    qualificationAllowsSelection(data.value?.form.qualification) &&
    data.value.insurance.status === 'eligible' &&
    !rejectedForm.value &&
    !loading.value &&
    !unknown.value &&
    !busy.value,
);
const summary = computed(() =>
  preferences.value.map((preference) => {
    const session = data.value?.form.sessions.find((item) => item.id === preference.sessionId);
    if (!session) return '场次已变化，请重新选择';
    const positions = preference.positionIds.map(
      (positionId, index) =>
        `第 ${index + 1} 志愿：${session.positions.find((item) => item.id === positionId)?.name ?? '岗位已变化'}`,
    );
    return `${session.name} · ${beijing(session.startAt)} 至 ${beijing(session.endAt)}\n${positions.length ? positions.join('；') : session.positions.length ? '请选择岗位志愿' : '本场次不分岗位'}`;
  }),
);
async function focusError() {
  await nextTick();
  if (!active) return;
  const element = errors.value.sessions
    ? document.getElementById('registration-sessions')
    : document.getElementById('field-' + Object.keys(errors.value)[0]);
  element?.scrollIntoView({ block: 'center' });
  const control = errors.value.sessions
    ? undefined
    : element?.querySelector<HTMLElement>(
        'input:not([type="file"]):not(:disabled), textarea, select, button',
      );
  (control ?? element)?.focus({ preventScroll: true });
}
function edited() {
  dirty.value =
    JSON.stringify({ answers: answers.value, preferences: preferences.value }) !== baseline;
  saveDraft(draftKey, { answers: answers.value, preferences: preferences.value });
}
function updateAnswers(next: Record<string, unknown>) {
  const previous = answers.value;
  answers.value = next;
  for (const question of data.value?.form.questions ?? []) {
    if (
      Object.hasOwn(errors.value, question.code) &&
      previous[question.code] !== next[question.code]
    ) {
      errors.value[question.code] = questionError(question, next[question.code]);
    }
  }
  edited();
}
async function submit() {
  if (!canSubmit.value || !data.value) return;
  errors.value = {};
  retryUpload.value = false;
  errorMessage.value = registrationBlock(data.value.activity) ?? '';
  if (errorMessage.value) return;
  for (const q of data.value.form.questions) {
    const e = questionError(q, answers.value[q.code]);
    if (e) errors.value[q.code] = e;
  }
  const p = preferenceError(preferences.value, data.value.form.sessions);
  if (p) errors.value.sessions = p;
  if (Object.keys(errors.value).length) {
    await focusError();
    return;
  }
  busy.value = true;
  const generation = formLoad;
  const form = data.value.form;
  const invite = acceptingInvite ? data.value.activity.registrationInvite : undefined;
  try {
    await showConfirmDialog({
      title: invite ? '接受邀请并提交报名' : '确认提交报名',
      message: `${data.value.activity.title}\n${summary.value.join('\n\n')}\n\n提交不代表场次已录取。${mock ? '所有数据均为演示。' : ''}`,
    });
  } catch {
    busy.value = false;
    return;
  }
  if (!active || !auth.ready || auth.member?.id !== actorId || generation !== formLoad) {
    busy.value = false;
    return;
  }
  errorMessage.value = registrationBlock(data.value.activity) ?? '';
  if (errorMessage.value) {
    busy.value = false;
    return;
  }
  try {
    const received = await getData().registrations.submit({
      activityId: id,
      ...(invite ? { invitationId: invite.id } : {}),
      key: key.value,
      formVersion: form.version,
      answers: answers.value,
      preferences: preferences.value,
    });
    if (!active) return;
    result.value = received;
    dirty.value = false;
    clearDraft(draftKey);
  } catch (e) {
    if (!active) return;
    const err = appError(e);
    errorMessage.value = err.message;
    retryUpload.value = e instanceof RegistrationUploadError;
    if (e instanceof RegistrationFormVersionError) rejectedForm.value = form;
    if (err.fieldErrors) {
      const fields = new Set(data.value.form.questions.map((question) => question.code));
      errors.value = Object.fromEntries(
        Object.entries(err.fieldErrors).filter(
          ([code, message]) =>
            safeField(code) &&
            fields.has(code) &&
            typeof message === 'string' &&
            message.length > 0,
        ),
      );
      if (Object.keys(errors.value).length) await focusError();
    }
    if (err.kind === 'result-unknown') unknown.value = true;
    if (err.kind === 'conflict') {
      saveDraft(draftKey, { answers: answers.value, preferences: preferences.value });
    }
  } finally {
    busy.value = false;
  }
}
async function query() {
  if (busy.value) return;
  busy.value = true;
  try {
    const existing = await getData().registrations.getResult(id);
    if (!active) return;
    if (existing) {
      result.value = existing;
      unknown.value = false;
      dirty.value = false;
      clearDraft(draftKey);
    } else errorMessage.value = '暂无可确认的原结果，请联系负责人，勿重复提交';
  } catch (e) {
    errorMessage.value = appError(e).message;
  } finally {
    busy.value = false;
  }
}
function startEditing() {
  result.value = undefined;
  key.value = crypto.randomUUID();
}
onBeforeRouteLeave(async (to) => {
  if (!auth.ready) return true;
  if (busy.value) return false;
  if (to.name === 'insurance' && to.query.fromActivity === id) {
    saveDraft(draftKey, { answers: answers.value, preferences: preferences.value });
    return true;
  }
  if (unknown.value) {
    try {
      await showConfirmDialog({
        title: '结果尚未确认',
        message: '离开后请从我的活动查询，不能另建一次报名。是否离开？',
      });
      return true;
    } catch {
      return false;
    }
  }
  if (!dirty.value) return true;
  try {
    await showConfirmDialog({
      title: mock ? '保留演示草稿并离开？' : '保留报名草稿并离开？',
      message: '当前会话可恢复输入；刷新后敏感答案与附件需重新填写。',
    });
    saveDraft(draftKey, { answers: answers.value, preferences: preferences.value });
    return true;
  } catch {
    return false;
  }
});
function beforeUnload(e: BeforeUnloadEvent) {
  if (dirty.value || unknown.value) {
    e.preventDefault();
    e.returnValue = '';
  }
}
window.addEventListener('beforeunload', beforeUnload);
onUnmounted(() => {
  active = false;
  formLoad++;
  window.removeEventListener('beforeunload', beforeUnload);
});
</script>
<template>
  <div class="page">
    <page-state :loading="loading" :error="error" @retry="load"
      ><template v-if="data"
        ><div class="page-intro">
          <h1>{{ data.activity.title }}</h1>
          <p class="muted">
            {{
              acceptingInvite
                ? data.activity.registrationInvite?.positionId
                  ? '请核对邀请指定的场次与岗位。'
                  : data.activity.registrationInvite?.sessionId
                    ? '请在邀请指定的场次内选择岗位。'
                    : '请核对场次与岗位后接受邀请。'
                : '选择本次报名的场次与岗位。'
            }}
          </p>
        </div>
        <template v-if="result"
          ><registration-result
            :result="result"
            :activity-sessions="data.activity.sessions"
            links
          /><van-button v-if="result.canEdit" plain @click="startEditing"
            >开始修改当前报名</van-button
          ></template
        >
        <template v-else
          ><insurance-requirement-card
            :eligibility="data.insurance"
            :activity-id="id"
            :invitation="acceptingInvite"
          />
          <p class="notice">
            {{
              mock ? '只填写合成演示资料。' : ''
            }}场次选择保留在当前会话；敏感答案与本地附件刷新后需重新填写。
          </p>
          <van-form
            class="registration-form"
            novalidate
            :show-error-message="false"
            @submit="submit"
            ><section class="panel form-section" :inert="busy">
              <div class="form-section-heading">
                <span class="step-index" aria-hidden="true">1</span>
                <div>
                  <h2>选择场次与岗位</h2>
                  <p class="help">先确认能到场的场次，再按意愿顺序选择岗位。</p>
                </div>
              </div>
              <p v-if="data.form.qualification?.result !== 'pass'" class="notice">
                {{ qualificationMessage(data.form.qualification) }}
              </p>
              <div
                id="registration-sessions"
                tabindex="-1"
                :aria-invalid="Boolean(errors.sessions)"
                :aria-describedby="errors.sessions ? 'registration-sessions-error' : undefined"
              >
                <session-position-selector
                  v-model="preferences"
                  :sessions="data.form.sessions"
                  @update:model-value="edited"
                />
                <p
                  v-if="errors.sessions"
                  id="registration-sessions-error"
                  role="alert"
                  class="field-error"
                >
                  {{ errors.sessions }}
                </p>
              </div>
            </section>
            <section class="panel form-section" :inert="busy">
              <div class="form-section-heading">
                <span class="step-index" aria-hidden="true">2</span>
                <div>
                  <h2>报名信息</h2>
                  <p class="help">只填写本次活动需要的信息；必填项会在提交前逐项核对。</p>
                </div>
              </div>
              <dynamic-questions
                :model-value="answers"
                :questions="data.form.questions"
                :errors="errors"
                @update:model-value="updateAnswers"
              />
            </section>
            <div v-if="errorMessage" role="alert" class="error-box form-error">
              <p>{{ errorMessage }}</p>
              <van-button v-if="unknown" plain :loading="busy" @click="query"
                >查询原报名结果</van-button
              ><van-button v-else-if="rejectedForm" plain @click="load">刷新定义并核对</van-button>
            </div>
            <section v-if="summary.length" class="panel form-summary" aria-label="报名摘要">
              <div class="form-section-heading">
                <span class="step-index" aria-hidden="true">3</span>
                <div>
                  <h3>本次报名摘要</h3>
                  <p class="help">提交报名不代表场次已录取。</p>
                </div>
              </div>
              <p v-for="(line, index) in summary" :key="index" class="long-text summary-lines">
                {{ line }}
              </p>
            </section>
            <div class="action-bar form-action-bar">
              <p v-if="!canSubmit && !busy && !unknown && !rejectedForm" class="help action-hint">
                {{ unavailable || '报名条件尚未满足，请先核对活动和保险。' }}
              </p>
              <van-button
                native-type="submit"
                type="primary"
                block
                :disabled="!canSubmit"
                :loading="busy"
                >{{ retryUpload ? '重新上传并提交报名' : '核对并提交报名' }}</van-button
              >
            </div>
          </van-form></template
        >
      </template></page-state
    >
  </div>
</template>
