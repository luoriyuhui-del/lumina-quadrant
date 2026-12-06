<template>
  <button
    class="pill-btn morph-btn tap-scale"
    :class="[
      `pill-btn--${variant}`,
      `morph-btn--${resolvedStatus}`,
      { 'morph-btn--full': full },
    ]"
    :disabled="disabled || resolvedStatus === 'loading'"
    @tap="handleTap"
  >
    <view v-if="resolvedStatus === 'loading'" class="morph-btn__row">
      <view class="morph-btn__spinner" />
      <text>{{ loadingLabel }}</text>
    </view>
    <view v-else-if="resolvedStatus === 'success'" class="morph-btn__row">
      <wd-icon name="check" size="15px" color="#ffffff" />
      <text>{{ successLabel }}</text>
    </view>
    <view v-else class="morph-btn__row">
      <slot />
    </view>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'

export type MorphStatus = 'idle' | 'loading' | 'success' | 'error'

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'soft' | 'ai'
    status?: MorphStatus
    loading?: boolean
    loadingLabel?: string
    successLabel?: string
    disabled?: boolean
    full?: boolean
  }>(),
  {
    variant: 'primary',
    status: undefined,
    loading: false,
    loadingLabel: '处理中…',
    successLabel: '已完成',
    disabled: false,
    full: true,
  },
)

const emit = defineEmits<{
  tap: []
}>()

const resolvedStatus = computed<MorphStatus>(
  () => props.status ?? (props.loading ? 'loading' : 'idle'),
)

function handleTap() {
  if (props.disabled || resolvedStatus.value === 'loading') return
  emit('tap')
}
</script>

<style scoped lang="scss">
.morph-btn {
  transition:
    transform 180ms ease,
    border-radius 220ms ease,
    background-color 180ms ease,
    opacity 160ms ease;
}

.morph-btn--full {
  width: 100%;
  min-height: 46px;
}

.morph-btn--success {
  background: #10b981 !important;
  color: #ffffff !important;
  box-shadow: 0 8px 20px rgba(16, 185, 129, 0.25) !important;
}

.morph-btn--error {
  animation: mp-morph-shake 340ms ease;
}

.morph-btn__row {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
}

.morph-btn__spinner {
  width: 14px;
  height: 14px;
  border-radius: 999px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  animation: mp-morph-spin 640ms linear infinite;
}

@keyframes mp-morph-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes mp-morph-shake {
  0%,
  100% {
    transform: translateX(0);
  }
  20% {
    transform: translateX(-5px);
  }
  45% {
    transform: translateX(5px);
  }
  70% {
    transform: translateX(-3px);
  }
}
</style>
