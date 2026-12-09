<template>
  <view class="page-shell" :class="{ 'theme-dark': ui.dark, 'theme-calm': ui.calmMode }">
    <AmbientGlow
      :tone="selectedQuadrant === 'ALL' ? 'neutral' : selectedQuadrant"
      :calm="ui.calmMode"
    />
    <TopNavBar title="四象限矩阵" subtitle="轻重缓急总览">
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
      <!-- 紧凑纸页十字细线 2×2 象限切换板 -->
      <view class="matrix-board bento-card">
        <view
          v-for="q in QUADRANT_META"
          :key="q.id"
          class="matrix-cell tap-scale"
          :class="[
            `matrix-cell--${q.id}`,
            { 'is-active': selectedQuadrant === q.id },
          ]"
          @tap="toggleQuadrant(q.id)"
        >
          <view class="matrix-cell__top">
            <view class="matrix-cell__id">
              <view class="matrix-cell__dot" />
              <text class="matrix-cell__code">{{ q.id }}</text>
              <text class="matrix-cell__short">{{ q.short }}</text>
            </view>
            <text class="matrix-cell__num editorial-title num">{{ countByQuadrant(q.id) }}</text>
          </view>
          <text class="matrix-cell__title">{{ q.title }}</text>
        </view>
      </view>

      <!-- 编辑部细下划线状态筛选条 -->
      <view class="filter-tabs">
        <view
          v-for="tab in statusTabs"
          :key="tab.key"
          class="filter-tab tap-scale"
          :class="{ 'is-on': statusFilter === tab.key }"
          @tap="statusFilter = tab.key"
        >
          <text>{{ tab.label }}</text>
        </view>
      </view>

      <!-- 下方全宽轻盈任务流 -->
      <view class="section-header">
        <text class="section-title">{{ currentListTitle }}</text>
        <text class="section-count">{{ filteredTasks.length }} 项 · 左滑操作</text>
      </view>

      <view v-if="taskStore.error" class="bento-card state-box state-box--error">
        <text class="state-box__msg">{{ taskStore.error }}</text>
        <text class="state-box__retry tap-scale" @tap="load">重新加载</text>
      </view>

      <view v-if="taskStore.loading && !taskStore.loaded" class="bento-card state-box">
        <text class="state-box__msg">正在读取四象限任务…</text>
      </view>

      <view
        v-else-if="filteredTasks.length === 0 && !taskStore.error"
        class="bento-card empty-box"
      >
        <text>当前象限很清爽，点击底部「+」可速记或语音拆解新任务。</text>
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
import { computed, onUnmounted, ref } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import type { Quadrant, Task } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useTaskStore } from '@/stores/tasks'
import { useUiStore } from '@/stores/ui'
import { QUADRANT_META } from '@/utils/dates'
import { startMpRealtimeSync, subscribeMpSyncRefresh } from '@/utils/realtimeSync'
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

let unsubSync: (() => void) | null = null

async function load() {
  const ok = await auth.ensureAuthenticated()
  if (!ok) return
  if (auth.user?.id) startMpRealtimeSync(auth.user.id)
  await taskStore.refreshAll()
}

onShow(() => {
  void load().catch(() => {
    // 错误已写入 taskStore.error
  })
  if (!unsubSync) {
    unsubSync = subscribeMpSyncRefresh(() => {
      void load()
    })
  }
})

onHide(() => {
  unsubSync?.()
  unsubSync = null
})

onUnmounted(() => {
  unsubSync?.()
  unsubSync = null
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
  padding: 5px 11px;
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
  border-color: var(--brand-border);
  color: var(--brand);
}

/* 十字细线纸页四宫格 */
.matrix-board {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  background: var(--border-hair);
  overflow: hidden;
}

.matrix-cell {
  background: var(--bg-card);
  padding: 12px 13px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  cursor: pointer;
  transition: background-color 160ms ease;
}

.matrix-cell__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.matrix-cell__id {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.matrix-cell__dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
}

.matrix-cell__code {
  font-size: 12px;
  font-weight: 800;
}

.matrix-cell__short {
  font-size: 11px;
  color: var(--text-muted);
}

.matrix-cell__num {
  font-size: 22px;
  line-height: 1;
}

.matrix-cell__title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary);
}

.matrix-cell--Q1 {
  .matrix-cell__dot { background: var(--q1); }
  .matrix-cell__code,
  .matrix-cell__num { color: var(--q1); }
  &.is-active { background: var(--q1-bg); }
}

.matrix-cell--Q2 {
  .matrix-cell__dot { background: var(--q2); }
  .matrix-cell__code,
  .matrix-cell__num { color: var(--q2); }
  &.is-active { background: var(--q2-bg); }
}

.matrix-cell--Q3 {
  .matrix-cell__dot { background: var(--q3); }
  .matrix-cell__code,
  .matrix-cell__num { color: var(--q3); }
  &.is-active { background: var(--q3-bg); }
}

.matrix-cell--Q4 {
  .matrix-cell__dot { background: var(--q4); }
  .matrix-cell__code,
  .matrix-cell__num { color: var(--q4); }
  &.is-active { background: var(--q4-bg); }
}

/* 细下划线筛选栏 */
.filter-tabs {
  display: flex;
  align-items: center;
  gap: 20px;
  margin-top: 14px;
  border-bottom: 1px solid var(--border-hair);
  padding: 0 2px;
}

.filter-tab {
  position: relative;
  padding: 7px 2px 9px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
}

.filter-tab.is-on {
  color: var(--text-primary);
}

.filter-tab.is-on::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  border-radius: 999px;
  background: var(--brand);
}
</style>
