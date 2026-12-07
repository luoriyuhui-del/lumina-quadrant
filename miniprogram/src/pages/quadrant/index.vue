<template>
  <view class="page-shell" :class="{ 'theme-dark': ui.dark, 'theme-calm': ui.calmMode }">
    <AmbientGlow
      :tone="selectedQuadrant === 'ALL' ? 'neutral' : selectedQuadrant"
      :calm="ui.calmMode"
    />
    <TopNavBar title="四象限矩阵" subtitle="Eisenhower Bento">
      <template #right>
        <view
          class="scope-pill tap-scale"
          :class="{ 'is-on': selectedQuadrant === 'ALL' }"
          @tap="selectedQuadrant = 'ALL'"
        >
          <text>全部 {{ activeTasks.length }}</text>
        </view>
      </template>
    </TopNavBar>

    <view class="page-body">
      <!-- 顶部 2×2 Bento 迷你矩阵卡 -->
      <view class="bento-matrix">
        <view
          v-for="q in QUADRANT_META"
          :key="q.id"
          class="matrix-tile tap-scale"
          :class="[
            `matrix-tile--${q.id}`,
            { 'is-active': selectedQuadrant === q.id },
          ]"
          @tap="toggleQuadrant(q.id)"
        >
          <view class="matrix-tile__top">
            <text class="matrix-tile__code">{{ q.id }}</text>
            <text class="matrix-tile__short">{{ q.short }}</text>
          </view>
          <text class="matrix-tile__num num">{{ countByQuadrant(q.id) }}</text>
          <text class="matrix-tile__title">{{ q.title }}</text>
        </view>
      </view>

      <!-- 状态筛选胶囊 -->
      <view class="filter-row">
        <view
          v-for="tab in statusTabs"
          :key="tab.key"
          class="filter-chip tap-scale"
          :class="{ 'is-on': statusFilter === tab.key }"
          @tap="statusFilter = tab.key"
        >
          <text>{{ tab.label }}</text>
        </view>
      </view>

      <!-- 下方全宽沉浸任务流 -->
      <view class="section-header">
        <text class="section-title">{{ currentListTitle }}</text>
        <text class="section-count">{{ filteredTasks.length }} 项 · 左滑快捷操作</text>
      </view>

      <view v-if="filteredTasks.length === 0" class="bento-card empty-box">
        <text>当前象限很清爽，点击底部「+」可速记或用 AI 拆解新任务。</text>
      </view>

      <TaskCard
        v-for="task in filteredTasks"
        :key="task.id"
        :task="task"
        @changed="load"
        @focus="openFocus"
        @unstuck="ui.openStuckCoach"
        @move="ui.openQuadrantPicker"
      />
    </view>

    <CustomTabBar
      current="quadrant"
      :default-quadrant="selectedQuadrant === 'ALL' ? 'Q2' : selectedQuadrant"
    />
    <AppOverlays @changed="load" />
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import type { Quadrant, Task } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useTaskStore } from '@/stores/tasks'
import { useUiStore } from '@/stores/ui'
import { QUADRANT_META } from '@/utils/dates'
import TopNavBar from '@/components/TopNavBar.vue'
import AmbientGlow from '@/components/AmbientGlow.vue'
import CustomTabBar from '@/components/CustomTabBar.vue'
import TaskCard from '@/components/TaskCard.vue'
import AppOverlays from '@/components/AppOverlays.vue'

const auth = useAuthStore()
const taskStore = useTaskStore()
const ui = useUiStore()

const selectedQuadrant = ref<Quadrant | 'ALL'>('Q1')
const statusFilter = ref<'ACTIVE' | 'DONE' | 'ALL'>('ACTIVE')

const statusTabs = [
  { key: 'ACTIVE', label: '待处理' },
  { key: 'DONE', label: '已完成' },
  { key: 'ALL', label: '全部状态' },
] as const

async function load() {
  const ok = await auth.ensureAuthenticated()
  if (!ok) return
  await taskStore.refreshAll()
}

onShow(() => {
  void load()
})

const activeTasks = computed(() =>
  taskStore.allTasks.filter(
    (t) => t.status === 'TODO' || t.status === 'IN_PROGRESS',
  ),
)

function countByQuadrant(q: Quadrant): number {
  return activeTasks.value.filter((t) => t.quadrant === q).length
}

function toggleQuadrant(q: Quadrant) {
  selectedQuadrant.value = q
}

const filteredTasks = computed(() => {
  return taskStore.allTasks.filter((t) => {
    if (selectedQuadrant.value !== 'ALL' && t.quadrant !== selectedQuadrant.value) {
      return false
    }
    if (statusFilter.value === 'ACTIVE') {
      return t.status === 'TODO' || t.status === 'IN_PROGRESS'
    }
    if (statusFilter.value === 'DONE') {
      return t.status === 'COMPLETED' || t.status === 'CANCELLED'
    }
    return true
  })
})

const currentListTitle = computed(() => {
  if (selectedQuadrant.value === 'ALL') return '全部象限任务'
  const meta = QUADRANT_META.find((m) => m.id === selectedQuadrant.value)
  return meta ? `${meta.id} · ${meta.title}` : '任务列表'
})

function openFocus(task: Task) {
  taskStore.setFocusTask(task)
  uni.navigateTo({ url: '/pages/focus/index' })
}
</script>

<style scoped lang="scss">
.scope-pill {
  padding: 6px 11px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  cursor: pointer;
}

.scope-pill.is-on {
  background: var(--brand-soft);
  border-color: var(--brand);
  color: var(--brand);
}

.bento-matrix {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.matrix-tile {
  padding: 13px 14px;
  border-radius: var(--radius-card);
  border: 1.5px solid transparent;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 2px;
  cursor: pointer;
  transition: transform 140ms ease, border-color 140ms ease;
}

.matrix-tile--Q1 {
  background: var(--q1-bg);
  .matrix-tile__code,
  .matrix-tile__num { color: var(--q1); }
  &.is-active { border-color: var(--q1); }
}

.matrix-tile--Q2 {
  background: var(--q2-bg);
  .matrix-tile__code,
  .matrix-tile__num { color: var(--q2); }
  &.is-active { border-color: var(--q2); }
}

.matrix-tile--Q3 {
  background: var(--q3-bg);
  .matrix-tile__code,
  .matrix-tile__num { color: var(--q3); }
  &.is-active { border-color: var(--q3); }
}

.matrix-tile--Q4 {
  background: var(--q4-bg);
  .matrix-tile__code,
  .matrix-tile__num { color: var(--q4); }
  &.is-active { border-color: var(--q4); }
}

.matrix-tile__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.matrix-tile__code {
  font-size: 12px;
  font-weight: 800;
}

.matrix-tile__short {
  font-size: 11px;
  color: var(--text-secondary);
  font-weight: 500;
}

.matrix-tile__num {
  font-size: 28px;
  font-weight: 800;
  line-height: 1.15;
  margin-top: 2px;
}

.matrix-tile__title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary);
}

.filter-row {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}

.filter-chip {
  padding: 6px 13px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-secondary);
  cursor: pointer;
}

.filter-chip.is-on {
  background: var(--text-primary);
  color: var(--bg-card);
  border-color: var(--text-primary);
}
</style>
