<template>
  <view class="page-shell" :class="{ 'theme-dark': ui.dark, 'theme-calm': ui.calmMode }">
    <TopNavBar title="今日聚焦" :subtitle="todayLabel">
      <template #right>
        <view
          v-if="auth.user?.demo"
          class="demo-chip tap-scale"
          @tap="ui.profileOpen = true"
        >
          <text>演示</text>
        </view>
      </template>
    </TopNavBar>

    <view class="page-body">
      <!-- 顶部横向快捷情景条（单行纤细 Bento 胶囊） -->
      <HorizontalStrip>
        <view class="quick-pill tap-scale" @tap="ui.openCapture('Q1')">
          <view class="quick-pill__dot quick-pill__dot--q1" />
          <text class="quick-pill__text">Q1 急办</text>
        </view>
        <view class="quick-pill tap-scale" @tap="ui.openCapture('Q2')">
          <view class="quick-pill__dot quick-pill__dot--q2" />
          <text class="quick-pill__text">Q2 重要</text>
        </view>
        <view class="quick-pill quick-pill--ai tap-scale" @tap="ui.openCapture('Q2')">
          <wd-icon name="star-on" size="12px" color="var(--ai-accent)" />
          <text class="quick-pill__text">AI 拆解</text>
        </view>
        <view
          v-if="nextTask"
          class="quick-pill tap-scale"
          @tap="openFocus(nextTask)"
        >
          <wd-icon name="clock" size="12px" color="var(--brand)" />
          <text class="quick-pill__text">旋钮专注</text>
        </view>
        <view class="quick-pill tap-scale" @tap="goReview">
          <wd-icon name="edit-outline" size="12px" color="var(--text-secondary)" />
          <text class="quick-pill__text">写复盘</text>
        </view>
      </HorizontalStrip>

      <!-- 顶部双联 Bento 概览卡 -->
      <view class="bento-pair">
        <view class="bento-card stat-tile">
          <text class="stat-tile__label">今日推进</text>
          <view class="stat-tile__row">
            <text class="stat-tile__num num">{{ doneTodayCount }}</text>
            <text class="stat-tile__sub num">/ {{ totalTodayScope }} 项</text>
          </view>
          <view class="mini-track">
            <view class="mini-fill" :style="{ width: `${todayProgressPct}%` }" />
          </view>
        </view>

        <view class="bento-card stat-tile">
          <text class="stat-tile__label">近 7 日专注</text>
          <view class="stat-tile__row">
            <text class="stat-tile__num num">{{ weekFocusMinutes }}</text>
            <text class="stat-tile__sub">分钟</text>
          </view>
          <text class="stat-tile__hint">
            {{ overdueList.length > 0 ? `${overdueList.length} 项逾期待清` : '节奏平稳无逾期' }}
          </text>
        </view>
      </view>

      <!-- 下一件重点 Spotlight 卡 -->
      <view v-if="nextTask" class="spotlight-card">
        <view class="spotlight-card__top">
          <text class="spotlight-eyebrow">先做这一件 · {{ nextReason }}</text>
          <text class="spotlight-q">{{ nextTask.quadrant }}</text>
        </view>
        <text class="spotlight-title">{{ nextTask.title }}</text>
        <view v-if="nextTask.firstStep" class="spotlight-step">
          <text>▸ {{ nextTask.firstStep }}</text>
        </view>
        <view class="spotlight-actions">
          <button
            class="pill-btn pill-btn--primary spotlight-go tap-scale"
            @tap="openFocus(nextTask)"
          >
            <wd-icon name="clock" size="15px" color="#ffffff" />
            先做 2 分钟
          </button>
          <button
            v-if="candidates.length > 1"
            class="pill-btn pill-btn--soft tap-scale"
            @tap="swapNext"
          >
            换一件
          </button>
        </view>
      </view>

      <view v-else class="bento-card empty-box">
        <text>今天没有待办了。点击底部「+」速记或用 AI 拆解一条新任务吧。</text>
      </view>

      <!-- 逾期分组 -->
      <view v-if="overdueRest.length > 0">
        <view class="section-header">
          <text class="section-title section-title--danger">逾期未完成</text>
          <text class="section-count">{{ overdueRest.length }} 项</text>
        </view>
        <TaskCard
          v-for="task in overdueRest"
          :key="task.id"
          :task="task"
          @changed="load"
          @focus="openFocus"
          @unstuck="ui.openStuckCoach"
          @move="ui.openQuadrantPicker"
        />
      </view>

      <!-- 今日分组 -->
      <view v-if="todayRest.length > 0">
        <view class="section-header">
          <text class="section-title">今天安排</text>
          <text class="section-count">{{ todayRest.length }} 项</text>
        </view>
        <TaskCard
          v-for="task in todayRest"
          :key="task.id"
          :task="task"
          @changed="load"
          @focus="openFocus"
          @unstuck="ui.openStuckCoach"
          @move="ui.openQuadrantPicker"
        />
      </view>

      <!-- 今日已完成 -->
      <view v-if="doneList.length > 0">
        <view class="section-header">
          <text class="section-title">今日已完成</text>
          <text class="section-count">{{ doneList.length }} 项</text>
        </view>
        <TaskCard
          v-for="task in doneList"
          :key="task.id"
          :task="task"
          @changed="load"
          @focus="openFocus"
          @unstuck="ui.openStuckCoach"
          @move="ui.openQuadrantPicker"
        />
      </view>
    </view>

    <CustomTabBar current="today" />
    <AppOverlays @changed="load" />
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { luminaApi } from '@/api/lumina'
import type { Task } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useTaskStore } from '@/stores/tasks'
import { useUiStore } from '@/stores/ui'
import { formatCnDate, todayInShanghai } from '@/utils/dates'
import TopNavBar from '@/components/TopNavBar.vue'
import CustomTabBar from '@/components/CustomTabBar.vue'
import HorizontalStrip from '@/components/HorizontalStrip.vue'
import TaskCard from '@/components/TaskCard.vue'
import AppOverlays from '@/components/AppOverlays.vue'

const auth = useAuthStore()
const taskStore = useTaskStore()
const ui = useUiStore()
const skippedIds = ref<number[]>([])
const weekFocusMinutes = ref(0)

const todayLabel = computed(() => formatCnDate(todayInShanghai()))

function goReview() {
  uni.reLaunch({ url: '/pages/review/index' })
}

async function load() {
  const ok = await auth.ensureAuthenticated()
  if (!ok) return
  await taskStore.refreshAll()
  luminaApi
    .trends(7)
    .then((res) => {
      weekFocusMinutes.value = res.totalFocusMinutes ?? 0
    })
    .catch(() => {
      weekFocusMinutes.value = 0
    })
}

onShow(() => {
  void load()
})

const overdueList = computed(() => taskStore.todayData?.overdue ?? [])
const todayList = computed(() => taskStore.todayData?.today ?? [])
const doneList = computed(() => taskStore.todayData?.completedToday ?? [])

const candidates = computed<Task[]>(() => {
  const seen = new Set<number>()
  const out: Task[] = []
  const rank = { Q1: 0, Q2: 1, Q3: 2, Q4: 3 }
  const push = (t: Task) => {
    if (seen.has(t.id) || (t.status !== 'TODO' && t.status !== 'IN_PROGRESS')) return
    seen.add(t.id)
    out.push(t)
  }
  overdueList.value.forEach(push)
  todayList.value.forEach(push)
  ;[...taskStore.allTasks]
    .sort((a, b) => rank[a.quadrant] - rank[b.quadrant])
    .forEach(push)
  return out
})

const nextTask = computed<Task | null>(
  () =>
    candidates.value.find((t) => !skippedIds.value.includes(t.id)) ??
    candidates.value[0] ??
    null,
)

const nextReason = computed(() => {
  if (!nextTask.value) return ''
  if (overdueList.value.some((t) => t.id === nextTask.value!.id)) return '已逾期'
  if (todayList.value.some((t) => t.id === nextTask.value!.id)) return '今天计划'
  return '优先推进'
})

const overdueRest = computed(() =>
  overdueList.value.filter((t) => t.id !== nextTask.value?.id),
)
const todayRest = computed(() =>
  todayList.value.filter((t) => t.id !== nextTask.value?.id),
)

const doneTodayCount = computed(() => doneList.value.length)
const totalTodayScope = computed(
  () => todayList.value.length + doneList.value.length,
)
const todayProgressPct = computed(() =>
  totalTodayScope.value === 0
    ? 0
    : Math.round((doneTodayCount.value / totalTodayScope.value) * 100),
)

function swapNext() {
  if (!nextTask.value) return
  const next = [...skippedIds.value, nextTask.value.id]
  skippedIds.value = candidates.value.every((t) => next.includes(t.id)) ? [] : next
}

function openFocus(task: Task) {
  taskStore.setFocusTask(task)
  uni.navigateTo({ url: '/pages/focus/index' })
}
</script>

<style scoped lang="scss">
.demo-chip {
  padding: 5px 10px;
  border-radius: var(--radius-pill);
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
  font-size: 11.5px;
  font-weight: 700;
  color: var(--ai-accent);
}

.bento-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 14px;
}

.quick-pill {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.035);
  cursor: pointer;
}

.quick-pill__text {
  white-space: nowrap;
  line-height: 1;
}

.quick-pill--ai {
  background: var(--ai-surface);
  border-color: var(--ai-border);
  color: var(--ai-accent);
}

.quick-pill__dot {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 999px;
}

.quick-pill__dot--q1 {
  background: var(--q1);
}

.quick-pill__dot--q2 {
  background: var(--q2);
}

.stat-tile {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.stat-tile__label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
}

.stat-tile__row {
  display: flex;
  align-items: baseline;
  gap: 4px;
}

.stat-tile__num {
  font-size: 26px;
  font-weight: 800;
  color: var(--text-primary);
  line-height: 1.1;
}

.stat-tile__sub {
  font-size: 12.5px;
  color: var(--text-secondary);
}

.stat-tile__hint {
  font-size: 11.5px;
  color: var(--text-muted);
}

.mini-track {
  height: 6px;
  border-radius: 999px;
  background: var(--bg-subtle);
  overflow: hidden;
  margin-top: 2px;
}

.mini-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--brand);
}

.spotlight-card {
  padding: 18px;
  border-radius: 20px;
  background: linear-gradient(145deg, var(--bg-card) 0%, var(--brand-soft) 100%);
  border: 1.5px solid rgba(59, 111, 245, 0.22);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.spotlight-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.spotlight-eyebrow {
  font-size: 12px;
  font-weight: 700;
  color: var(--brand);
}

.spotlight-q {
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--bg-card);
  font-size: 11px;
  font-weight: 800;
  color: var(--text-primary);
}

.spotlight-title {
  font-size: 18px;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1.35;
}

.spotlight-step {
  padding: 8px 11px;
  border-radius: var(--radius-md);
  background: var(--bg-card);
  font-size: 13px;
  color: var(--text-secondary);
}

.spotlight-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 4px;
}

.spotlight-go {
  flex: 1;
}

.section-title--danger {
  color: var(--danger);
}
</style>
