<script setup lang="ts">
import { Button as VanButton, Icon as VanIcon, Loading as VanLoading } from 'vant';
import type { AppError } from '../../data/models';
defineProps<{
  loading?: boolean;
  error?: AppError;
  empty?: boolean;
  emptyText?: string;
  showFilterHint?: boolean;
}>();
defineEmits<{ retry: [] }>();
</script>
<template>
  <div v-if="loading" class="panel empty-state" role="status">
    <van-loading vertical>正在读取…</van-loading>
  </div>
  <div v-else-if="error" class="panel state-error" :data-kind="error.kind" role="alert">
    <van-icon
      :name="
        error.kind === 'result-unknown'
          ? 'question-o'
          : error.kind === 'forbidden'
            ? 'lock'
            : 'warning-o'
      "
      aria-hidden="true"
    />
    <h2>{{ error.kind === 'result-unknown' ? '结果暂未确认' : '暂时无法继续' }}</h2>
    <p>{{ error.message }}</p>
    <van-button plain @click="$emit('retry')">{{
      error.kind === 'result-unknown' ? '查询原结果' : '重新读取'
    }}</van-button>
  </div>
  <div v-else-if="empty" class="panel empty-state">
    <van-icon name="notes-o" aria-hidden="true" />
    <h2>{{ emptyText ?? '暂无记录' }}</h2>
    <p v-if="showFilterHint" class="help">请调整筛选条件后重试。</p>
    <slot name="empty" />
  </div>
  <slot v-else />
</template>
