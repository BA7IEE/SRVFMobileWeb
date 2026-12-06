<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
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
const h5 = __H5__;
const views = [
  { key: 'all', label: '全部参与' },
  { key: 'hours', label: '服务工时' },
  { key: 'points', label: '贡献分' },
] as const;
const view = ref<(typeof views)[number]['key']>('all');
const rows = computed(() =>
  (data.value?.records ?? []).filter((record) => {
    if (view.value === 'all') return true;
    return record.status !== 'pending' && record[view.value] !== null;
  }),
);
const selected = ref<ParticipationRecord>();
const detail = useResource(() =>
  selected.value
    ? getData().participation.getRecordDetail(selected.value.id)
    : Promise.resolve(undefined),
);
const detailHeading = ref<HTMLElement>();
async function openDetail(record: ParticipationRecord) {
  detail.cancel();
  selected.value = record;
  void detail.load();
  await nextTick();
  detailHeading.value?.focus();
}
function closeDetail() {
  selected.value = undefined;
  detail.cancel();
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
  <div class="page member-detail-page participation-page">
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
        <page-state :empty="!rows.length" empty-text="暂无此类参与记录">
          <h2 v-if="h5" class="ledger-title">参与账本</h2>
          <article v-for="r in rows" :key="r.id" class="record-row">
            <div class="record-main">
              <h2>{{ h5 && r.session ? r.session : r.title }}</h2>
              <p v-if="!h5 && r.session" class="member-detail-meta">{{ r.session }}</p>
              <status-badge :tone="r.status === 'pending' ? 'pending' : 'success'">{{
                r.status === 'pending'
                  ? '待认定'
                  : r.status === 'corrected'
                    ? '更正后结果'
                    : '已认定'
              }}</status-badge>
              <p v-if="r.historical" class="member-detail-meta">仅显示本人历史摘要。</p>
            </div>
            <div class="record-values" v-if="r.status !== 'pending'">
              <strong v-if="view !== 'points'">{{ decimal(r.hours, '小时') }}</strong>
              <span v-if="view !== 'hours'">{{ decimal(r.points, '分') }}</span>
            </div>
            <button
              type="button"
              class="text-button record-open"
              :aria-expanded="selected?.id === r.id"
              :aria-controls="selected?.id === r.id ? 'participation-detail' : undefined"
              @click="openDetail(r)"
            >
              查看记录说明
            </button>
          </article>
        </page-state>
        <section v-if="selected" id="participation-detail" class="member-block record-detail">
          <h2 ref="detailHeading" tabindex="-1">{{ selected.title }} · 记录说明</h2>
          <p class="member-detail-meta">{{ selected.session }}</p>
          <page-state
            :loading="detail.loading.value"
            :error="detail.error.value"
            @retry="detail.load"
          >
            <template v-if="detail.data.value">
              <dl class="detail-values" v-if="detail.data.value.status !== 'pending'">
                <div>
                  <dt>正式时长</dt>
                  <dd>{{ decimal(detail.data.value.hours, '小时') }}</dd>
                </div>
                <div>
                  <dt>贡献净额</dt>
                  <dd>{{ decimal(detail.data.value.points, '分') }}</dd>
                </div>
              </dl>
              <p class="member-detail-meta">
                {{
                  detail.data.value.status === 'pending'
                    ? '正在处理，没有结果不表示零小时。'
                    : !mock
                      ? '本条来自本人已生效的账本分录。'
                      : '当前为演示认定结果，正式结果需以接通后的记录为准。'
                }}
              </p>
            </template>
          </page-state>
          <button type="button" class="text-button" @click="closeDetail">关闭说明</button>
        </section>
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
.ledger-title {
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
.ledger-title {
  margin-top: 3px;
}
.record-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0 9px;
  align-items: start;
  padding: 10px 0 3px;
  border-top: 1px solid var(--srvf-member-line);
}
.record-main {
  display: grid;
  gap: 4px;
  justify-items: start;
}
.record-main h2 {
  font-size: 16px;
  overflow-wrap: anywhere;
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
  font-size: 13px;
}
.record-detail {
  display: grid;
  align-items: start;
}
.record-detail h2 {
  overflow-wrap: anywhere;
}
.record-detail > button {
  justify-self: start;
}
.detail-values {
  display: grid;
  gap: 6px;
  margin: 0;
}
.detail-values div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.detail-values dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
}
</style>
