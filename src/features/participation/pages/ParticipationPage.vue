<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { getData } from '../../../data';
import { useResource } from '../../../shared/composables/resource';
import { decimal } from '../../../shared/time';
import type { ParticipationRecord } from '../../../data/models';
import PageState from '../../../shared/components/PageState.vue';
import StatusBadge from '../../../shared/components/StatusBadge.vue';
const { data, loading, error, load } = useResource(async () => ({
  summary: await getData().participation.getSummary(),
  records: await getData().participation.listRecords(),
}));
const mock = __MOCK__;
const views = [
  { key: 'all', label: '全部参与' },
  { key: 'hours', label: '服务工时' },
  { key: 'points', label: '贡献分' },
] as const;
const view = ref<(typeof views)[number]['key']>('all');
const ledgerTypes: Record<string, { key: 'hours' | 'points'; label: string }> = {
  service_credit: { key: 'hours', label: '工时入账' },
  service_reversal: { key: 'hours', label: '工时冲回' },
  contribution_credit: { key: 'points', label: '贡献分入账' },
  contribution_reversal: { key: 'points', label: '贡献分冲回' },
};
function entryType(record: ParticipationRecord) {
  return record.entryTypeCode ? ledgerTypes[record.entryTypeCode] : undefined;
}
const punchTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
function elapsed(checkInAt: string, checkOutAt: string) {
  const seconds = Math.floor((Date.parse(checkOutAt) - Date.parse(checkInAt)) / 1000);
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}
const groups = computed(() => {
  const visible = (data.value?.records ?? []).filter((record) => {
    if (view.value === 'all') return true;
    const category = entryType(record);
    return (
      record.status !== 'pending' &&
      (category ? category.key === view.value : record[view.value] !== null)
    );
  });
  const grouped = new Map<string, ParticipationRecord[]>();
  for (const record of visible) {
    const key = record.activityId ?? record.id;
    const group = grouped.get(key);
    if (group) group.push(record);
    else grouped.set(key, [record]);
  }
  return [...grouped].map(([key, records]) => ({ key, title: records[0]!.title, records }));
});
const selected = ref<ParticipationRecord>();
const detail = useResource(() =>
  selected.value
    ? getData().participation.getRecordDetail(selected.value.id, selected.value.activityId)
    : Promise.resolve(undefined),
);
const page = ref<HTMLElement>();
let recordTrigger: HTMLButtonElement | undefined;
async function openDetail(record: ParticipationRecord, event: MouseEvent) {
  if (selected.value?.id === record.id) {
    closeDetail(true);
    return;
  }
  detail.cancel();
  recordTrigger = event.currentTarget as HTMLButtonElement;
  selected.value = record;
  void detail.load();
  await nextTick();
  page.value?.querySelector<HTMLElement>('#participation-detail h3')?.focus();
}
function closeDetail(restoreFocus = false) {
  selected.value = undefined;
  detail.cancel();
  if (restoreFocus) recordTrigger?.focus();
  recordTrigger = undefined;
}
function selectView(key: (typeof views)[number]['key']) {
  if (view.value === key) return;
  closeDetail();
  view.value = key;
}
onMounted(() => {
  void load();
});
</script>
<template>
  <div ref="page" class="page member-detail-page participation-page">
    <div class="member-detail-head"><h1>我的参与记录</h1></div>
    <page-state :loading="loading" :error="error" @retry="load">
      <template v-if="data">
        <div class="record-tabs" role="group" aria-label="记录类型">
          <button
            v-for="tab in views"
            :key="tab.key"
            type="button"
            :aria-pressed="view === tab.key"
            @click="selectView(tab.key)"
          >
            {{ tab.label }}
          </button>
        </div>
        <section class="record-summary" aria-labelledby="recognized-summary">
          <h2 id="recognized-summary">正式认定汇总{{ mock ? '（演示）' : '' }}</h2>
          <div class="summary-totals">
            <div v-if="view !== 'points'">
              <p>正式时长</p>
              <strong>{{ data.summary.hours ?? '待认定' }}</strong><small
                v-if="data.summary.hours !== null"
                >小时</small
              >
            </div>
            <div v-if="view !== 'hours'">
              <p>贡献净额</p>
              <strong>{{ data.summary.points ?? '待认定' }}</strong><small
                v-if="data.summary.points !== null"
                >分</small
              >
            </div>
          </div>
        </section>
        <page-state :empty="!groups.length" empty-text="暂无此类参与记录">
          <section v-for="group in groups" :key="group.key" class="ledger-group">
            <h2>{{ group.title }}</h2>
            <template v-for="r in group.records" :key="r.id">
              <article class="record-row">
                <div class="record-main">
                  <p v-if="r.ledgerDate || r.session" class="member-detail-meta">
                    {{ r.ledgerDate || r.session }}
                  </p>
                  <status-badge :tone="r.status === 'pending' ? 'pending' : 'success'">{{
                    r.status === 'pending'
                      ? '待认定'
                      : r.status === 'corrected'
                        ? '更正后结果'
                        : (entryType(r)?.label ?? '已认定')
                  }}</status-badge>
                  <p v-if="r.historical" class="member-detail-meta">仅显示本人历史摘要。</p>
                </div>
                <div v-if="r.status !== 'pending'" class="record-values">
                  <strong
                    v-if="entryType(r)?.key === 'hours' || (!entryType(r) && view !== 'points')"
                  >
                    {{ decimal(r.hours, '小时') }}
                  </strong>
                  <strong
                    v-if="entryType(r)?.key === 'points' || (!entryType(r) && view !== 'hours')"
                  >
                    {{ decimal(r.points, '分') }}
                  </strong>
                </div>
                <button
                  type="button"
                  class="text-button record-open"
                  :aria-expanded="selected?.id === r.id"
                  :aria-controls="selected?.id === r.id ? 'participation-detail' : undefined"
                  @click="openDetail(r, $event)"
                >
                  查看详情
                </button>
              </article>
              <section
                v-if="selected?.id === r.id"
                id="participation-detail"
                class="member-block record-detail"
                aria-labelledby="record-detail-title"
              >
                <h3 id="record-detail-title" tabindex="-1">参与记录详情</h3>
                <page-state
                  :loading="detail.loading.value"
                  :error="detail.error.value"
                  @retry="detail.load"
                >
                  <template v-if="detail.data.value">
                    <dl class="detail-values">
                      <div>
                        <dt>活动</dt>
                        <dd>
                          {{
                            detail.data.value.activityDetailsAvailable === false
                              ? r.title
                              : detail.data.value.title
                          }}
                        </dd>
                      </div>
                      <div>
                        <dt>场次</dt>
                        <dd>{{ detail.data.value.session || '场次名称暂不可读' }}</dd>
                      </div>
                      <div v-if="detail.data.value.ledgerDate">
                        <dt>记账日</dt>
                        <dd>{{ detail.data.value.ledgerDate }}</dd>
                      </div>
                      <div v-if="entryType(detail.data.value)">
                        <dt>记账类型</dt>
                        <dd>{{ entryType(detail.data.value)?.label }}</dd>
                      </div>
                      <template v-if="detail.data.value.status !== 'pending'">
                        <div>
                          <dt>正式时长</dt>
                          <dd>{{ decimal(detail.data.value.hours, '小时') }}</dd>
                        </div>
                        <div>
                          <dt>贡献净额</dt>
                          <dd>{{ decimal(detail.data.value.points, '分') }}</dd>
                        </div>
                      </template>
                    </dl>
                    <div
                      v-if="detail.data.value.entryTypeCode === 'service_credit'"
                      class="record-attendance"
                    >
                      <h4>出勤时间 <small>北京时间</small></h4>
                      <p
                        v-if="!detail.data.value.attendanceSegments?.length"
                        class="member-detail-meta"
                      >
                        这笔工时暂无可核对的签到、签退时间。
                      </p>
                      <dl
                        v-for="(segment, index) in detail.data.value.attendanceSegments"
                        :key="index"
                        class="detail-values"
                      >
                        <div>
                          <dt>
                            {{ segment.closeKind === 'adjusted' ? '结算开始时间' : '签到时间' }}
                          </dt>
                          <dd>
                            <time :datetime="segment.checkInAt">{{
                              punchTime.format(new Date(segment.checkInAt))
                            }}</time>
                          </dd>
                        </div>
                        <div>
                          <dt>
                            {{
                              segment.closeKind === 'check_out'
                                ? '签退时间'
                                : segment.closeKind === 'early_departure_close'
                                  ? '提前结束'
                                  : '结算结束时间'
                            }}
                          </dt>
                          <dd>
                            <time :datetime="segment.checkOutAt">{{
                              punchTime.format(new Date(segment.checkOutAt))
                            }}</time>
                          </dd>
                        </div>
                        <div>
                          <dt>出勤间隔</dt>
                          <dd>{{ elapsed(segment.checkInAt, segment.checkOutAt) }}</dd>
                        </div>
                      </dl>
                      <p
                        v-if="detail.data.value.attendanceSegments?.length"
                        class="member-detail-meta"
                      >
                        正式时长以上方结算值为准，跨日出勤按记账日入账。
                      </p>
                    </div>
                    <p class="member-detail-meta">
                      {{
                        detail.data.value.status === 'pending'
                          ? '正在处理，没有结果不表示零小时。'
                          : !mock
                            ? '本条来自本人已生效的账本分录。'
                            : '当前为演示认定结果，正式结果需以接通后的记录为准。'
                      }}
                    </p>
                    <router-link
                      v-if="
                        detail.data.value.activityDetailsAvailable && detail.data.value.activityId
                      "
                      :to="{
                        name: 'activity',
                        params: { activityId: detail.data.value.activityId },
                      }"
                      class="text-button"
                      >打开活动详情</router-link
                    >
                  </template>
                </page-state>
                <button type="button" class="text-button record-close" @click="closeDetail(true)">
                  关闭详情
                </button>
              </section>
            </template>
          </section>
        </page-state>
      </template>
    </page-state>
  </div>
</template>

<style scoped>
.participation-page {
  gap: 13px;
}
.record-tabs {
  display: flex;
  gap: 3px;
  padding: 3px;
  border-radius: 8px;
  background: var(--srvf-member-field);
}
.record-tabs button {
  flex: 1;
  min-height: 44px;
  border: 0;
  border-radius: 6px;
  color: var(--srvf-member-muted);
  background: transparent;
  font: inherit;
  font-size: 14px;
}
.record-tabs [aria-pressed='true'] {
  color: var(--srvf-member-ink);
  background: var(--srvf-bg-surface);
  font-weight: 700;
  box-shadow: 0 1px 4px rgb(16 47 57 / 10%);
}
.record-summary {
  padding: 13px 15px;
  border-radius: 8px;
  background: var(--srvf-member-field);
}
.record-summary h2,
.ledger-group h2 {
  font-size: 18px;
}
.summary-totals {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 12px;
  padding-top: 10px;
}
.summary-totals > div + div {
  border-inline-start: 1px solid var(--srvf-member-line);
  padding-inline-start: 12px;
}
.summary-totals p,
.summary-totals small {
  color: var(--srvf-member-muted);
  font-size: 13px;
}
.summary-totals strong {
  margin-inline-end: 5px;
  font: 650 31px/1.12 var(--srvf-member-digits);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.ledger-group {
  min-width: 0;
  margin-top: 5px;
}
.ledger-group h2 {
  padding-bottom: 6px;
  overflow-wrap: anywhere;
}
.record-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0 9px;
  align-items: start;
  padding: 8px 0 2px;
  border-top: 1px solid var(--srvf-member-line);
}
.record-main {
  display: grid;
  gap: 4px;
  justify-items: start;
}
.record-values {
  display: grid;
  justify-items: end;
  font-variant-numeric: tabular-nums;
}
.record-values span {
  color: var(--srvf-member-muted);
  font-size: 13px;
}
.record-open {
  grid-column: 1 / -1;
  justify-self: start;
  font-size: 14px;
}
.participation-page .record-detail {
  display: grid;
  align-items: start;
  margin-bottom: 12px;
  padding: 12px;
  border: 0;
  border-radius: 7px;
  background: var(--srvf-member-field);
}
.record-detail h3 {
  font-size: 17px;
}
.record-detail h2 {
  overflow-wrap: anywhere;
}
.record-detail > button {
  justify-self: start;
}
.record-attendance {
  display: grid;
  gap: 6px;
  padding-block: 8px;
}
.record-attendance h4 {
  margin: 0;
  font-size: 15px;
}
.record-attendance h4 small {
  margin-inline-start: 4px;
  color: var(--srvf-member-muted);
  font-weight: 400;
}
.record-attendance dl + dl {
  padding-top: 6px;
  border-top: 1px solid var(--srvf-member-line);
}
.detail-values {
  display: grid;
  gap: 6px;
  margin: 0;
}
.detail-values div {
  display: grid;
  grid-template-columns: 70px minmax(0, 1fr);
  gap: 8px;
  padding: 4px 0;
  border-bottom: 1px solid var(--srvf-member-line);
}
.detail-values dt {
  color: var(--srvf-member-muted);
  font-size: 14px;
}
.detail-values dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
</style>
