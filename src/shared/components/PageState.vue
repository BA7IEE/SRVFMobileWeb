<script setup lang="ts">
import { Button as VanButton, Icon as VanIcon } from 'vant';
import type { AppError } from '../../data/models';
defineProps<{
  loading?: boolean;
  error?: AppError;
  empty?: boolean;
  emptyText?: string;
  emptyHint?: string;
  emptyIcon?: string;
  skeletonRows?: number;
}>();
defineEmits<{ retry: [] }>();
</script>
<template>
  <div v-if="loading" class="skeleton-stack" role="status" aria-live="polite">
    <span class="visually-hidden">正在读取…</span>
    <div v-for="n in skeletonRows ?? 2" :key="n" class="panel skeleton-card" aria-hidden="true">
      <span class="skeleton-line" data-size="title" />
      <span class="skeleton-line" />
      <span class="skeleton-line" data-size="short" />
    </div>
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
    <van-icon :name="emptyIcon ?? 'notes-o'" aria-hidden="true" />
    <h2>{{ emptyText ?? '暂无记录' }}</h2>
    <p v-if="emptyHint" class="muted">{{ emptyHint }}</p>
    <slot name="empty" />
  </div>
  <slot v-else />
</template>
