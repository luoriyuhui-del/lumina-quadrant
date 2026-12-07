<template>
  <view v-if="ui.quadrantPickerTask" class="sheet-mask">
    <view class="sheet-backdrop" @tap="close" />
    <view class="sheet-panel">
      <view class="sheet-handle" />
      <text class="picker-title editorial-title">调整象限 · {{ ui.quadrantPickerTask.title }}</text>
      <view class="picker-grid">
        <view
          v-for="q in QUADRANT_META"
          :key="q.id"
          class="picker-tile tap-scale"
          :class="[`picker-tile--${q.id}`, { 'is-current': ui.quadrantPickerTask.quadrant === q.id }]"
          @tap="pick(q.id)"
        >
          <text class="picker-tile__code">{{ q.id }}</text>
          <text class="picker-tile__name">{{ q.title }}</text>
          <text class="picker-tile__hint">{{ q.hint }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { luminaApi } from '@/api/lumina'
import type { Quadrant } from '@/api/types'
import { useUiStore } from '@/stores/ui'
import { QUADRANT_FLAGS, QUADRANT_META } from '@/utils/dates'

const emit = defineEmits<{
  changed: []
}>()

const ui = useUiStore()
const busy = ref(false)

function close() {
  ui.closeQuadrantPicker()
}

async function pick(quadrant: Quadrant) {
  if (busy.value) return
  const task = ui.quadrantPickerTask
  if (!task) return
  if (task.quadrant === quadrant) {
    close()
    return
  }
  busy.value = true
  try {
    await luminaApi.updateTask(task.id, QUADRANT_FLAGS[quadrant])
    uni.showToast({ title: `已移入 ${quadrant}`, icon: 'none' })
    emit('changed')
    close()
  } catch (err) {
    uni.showToast({ title: err instanceof Error ? err.message : '移动失败', icon: 'none' })
  } finally {
    busy.value = false
  }
}
</script>

<style scoped lang="scss">
.picker-title {
  display: block;
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: 14px;
}

.picker-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.picker-tile {
  padding: 14px;
  border-radius: var(--radius-card);
  border: 1.5px solid var(--border-hair);
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
}

.picker-tile--Q1 { background: var(--q1-bg); .picker-tile__code { color: var(--q1); } }
.picker-tile--Q2 { background: var(--q2-bg); .picker-tile__code { color: var(--q2); } }
.picker-tile--Q3 { background: var(--q3-bg); .picker-tile__code { color: var(--q3); } }
.picker-tile--Q4 { background: var(--q4-bg); .picker-tile__code { color: var(--q4); } }

.picker-tile.is-current {
  border-color: var(--brand);
}

.picker-tile__code {
  font-size: 13px;
  font-weight: 800;
}

.picker-tile__name {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-primary);
}

.picker-tile__hint {
  font-size: 11.5px;
  color: var(--text-secondary);
}
</style>
