<template>
  <view class="mp-stack" :class="{ 'is-expanded': expanded }">
    <view class="mp-stack__head tap-scale" @tap="expanded = !expanded">
      <view class="mp-stack__title">
        <text>{{ title }}</text>
        <text class="mp-stack__badge num">{{ count }} 项</text>
      </view>
      <text class="mp-stack__toggle">{{ expanded ? '收起' : '展开全部' }}</text>
    </view>
    <view class="mp-stack__body">
      <slot :expanded="expanded" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'

const props = withDefaults(
  defineProps<{
    title: string
    count: number
    defaultExpanded?: boolean
  }>(),
  {
    defaultExpanded: false,
  },
)

const expanded = ref(props.defaultExpanded)
</script>

<style scoped lang="scss">
.mp-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mp-stack__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--brand-soft);
  cursor: pointer;
}

.mp-stack__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  color: var(--text-primary);
}

.mp-stack__badge {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--bg-card);
  color: var(--brand);
  font-size: 11px;
}

.mp-stack__toggle {
  font-size: 12px;
  font-weight: 600;
  color: var(--brand);
}

.mp-stack__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
