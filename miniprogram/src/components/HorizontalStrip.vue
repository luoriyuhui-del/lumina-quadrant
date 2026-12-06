<template>
  <view class="mp-hstrip">
    <scroll-view
      class="mp-hstrip__scroll"
      scroll-x
      :show-scrollbar="false"
      @scroll="onScroll"
    >
      <view class="mp-hstrip__inner">
        <slot />
      </view>
    </scroll-view>
    <view class="mp-hstrip__track">
      <view class="mp-hstrip__bar" :style="{ width: `${Math.round(progress * 100)}%` }" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'

const progress = ref(0.28)

function onScroll(event: { detail?: { scrollLeft?: number; scrollWidth?: number } }) {
  const left = event.detail?.scrollLeft ?? 0
  const width = event.detail?.scrollWidth ?? 1
  const ratio = Math.max(0.22, Math.min(1, (left + 160) / Math.max(160, width)))
  progress.value = ratio
}
</script>

<style scoped lang="scss">
.mp-hstrip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.mp-hstrip__scroll {
  width: 100%;
  white-space: nowrap;
}

.mp-hstrip__inner {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
  padding: 2px 2px 4px;
  width: max-content;
}

.mp-hstrip__track {
  height: 2px;
  width: 100%;
  border-radius: 999px;
  background: var(--border-hair);
  overflow: hidden;
}

.mp-hstrip__bar {
  height: 100%;
  border-radius: 999px;
  background: var(--brand);
  transition: width 140ms ease;
}
</style>
