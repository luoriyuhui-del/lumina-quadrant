<template>
  <view class="page-shell" :class="{ 'theme-dark': ui.dark, 'theme-calm': ui.calmMode }">
    <SecondFloorContainer
      ref="secondFloorRef"
      :calm="ui.calmMode"
      :scroll-top="pageScrollTop"
      @refresh="load"
    >
      <template #second-floor="{ close }">
        <view class="sanctuary-body">
          <view class="sanctuary-hero">
            <view class="breath-ring" :class="{ 'is-calm': ui.calmMode }">
              <view class="breath-ring__core">
                <text class="breath-ring__num num">2m</text>
                <text class="breath-ring__sub">深呼吸 · 放松</text>
              </view>
            </view>
            <text class="sanctuary-title">把注意力收回到眼前的 1 件事</text>
            <text class="sanctuary-desc">
              先启动 2 分钟就够了——最难的从来不是做完，而是开始。
            </text>
          </view>

          <view v-if="nextTask" class="bento-card sanctuary-task">
            <view class="sanctuary-task__top">
              <text class="spotlight-eyebrow">推荐立即开启</text>
              <text class="spotlight-q">{{ nextTask.quadrant }}</text>
            </view>
            <text class="sanctuary-task__title">{{ nextTask.title }}</text>
            <text v-if="nextTask.firstStep" class="sanctuary-task__step">
              ▸ {{ nextTask.firstStep }}
            </text>
            <button
              class="pill-btn pill-btn--primary sanctuary-cta tap-scale"
              @tap="launchSecondFloorFocus(close)"
            >
              <wd-icon name="clock" size="15px" color="#ffffff" />
              立刻开启 2 分钟闪电专注
            </button>
          </view>

          <view class="sanctuary-quick-grid">
            <view
              class="bento-card sanctuary-tile tap-scale"
              @tap="launchSecondFloorAi(close)"
            >
              <wd-icon name="star-on" size="18px" color="var(--ai-accent)" />
              <text class="sanctuary-tile__title">AI 闪念拆解</text>
              <text class="sanctuary-tile__sub">一句话生成四象限与微步</text>
            </view>
            <view
              class="bento-card sanctuary-tile tap-scale"
              @tap="launchSecondFloorReview(close)"
            >
              <wd-icon name="edit-outline" size="18px" color="var(--brand)" />
              <text class="sanctuary-tile__title">静心复盘</text>
              <text class="sanctuary-tile__sub">回顾今日推进与收获</text>
            </view>
          </view>
        </view>
      </template>

      <AmbientGlow :tone="ambientTone" :calm="ui.calmMode" />
      <TopNavBar :title="isRestDay ? '今日休整' : '今日聚焦'" :subtitle="todayLabel">
        <template #right>
          <view
            class="rest-pill tap-scale"
            :class="{ 'is-on': isRestDay }"
            @tap="toggleRestDay"
          >
            <text>{{ isRestDay ? '休整中' : '休整' }}</text>
          </view>
          <view
            class="floor-chip tap-scale"
            @tap="openSecondFloor"
          >
            <wd-icon name="arrow-down" size="11px" color="var(--ai-accent)" />
            <text>二楼</text>
          </view>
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
        <!-- 今日休整模式精简状态条 -->
        <view v-if="isRestDay" class="rest-banner">
          <view class="rest-banner__top">
            <text class="rest-banner__title">🌿 今日休整中</text>
            <view class="rest-banner__right">
              <text
                v-if="overdueRest.length > 0"
                class="rest-banner__toggle"
                @tap="showOverdueInRest = !showOverdueInRest"
              >
                {{ showOverdueInRest ? '收起逾期' : `暂缓 ${overdueRest.length} 项逾期` }}
              </text>
              <text class="rest-banner__end" @tap="toggleRestDay">结束</text>
            </view>
          </view>
        </view>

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

      <!-- AI 晨间减法简报 -->
      <MorningBriefingCard
        :date="todayKey"
        :briefing="morningBriefing"
        :tasks="taskStore.allTasks"
        @updated="morningBriefing = $event"
        @focus="openFocus"
        @changed="load"
      />

      <!-- 下一件重点 Spotlight 卡 / 扇形叠卡抽卡模式 -->
      <view v-if="nextTask" class="focus-stage">
        <view v-if="candidates.length > 1" class="stage-mode-bar">
          <text class="stage-mode-bar__label">当前聚焦推荐</text>
          <view class="stage-mode-switch">
            <view
              class="stage-mode-pill"
              :class="{ 'is-on': !deckMode }"
              @tap="deckMode = false"
            >
              <text>单卡</text>
            </view>
            <view
              class="stage-mode-pill"
              :class="{ 'is-on': deckMode }"
              @tap="deckMode = true"
            >
              <text>扇形叠卡</text>
            </view>
          </view>
        </view>

        <FanCardDeck
          v-if="deckMode && candidates.length > 1"
          :items="candidates"
          left-label="换一件"
          right-label="去专注"
          left-hint="← 换一件"
          right-hint="去专注 →"
          :calm="ui.calmMode"
          @swipe-right="openFocus"
          @change="onDeckChange"
        >
          <template #default="{ item }">
            <view class="fan-task-card">
              <view class="spotlight-card__top">
                <text class="spotlight-eyebrow">
                  左右滑动切卡 · {{ reasonOf(item) }}
                </text>
                <text class="spotlight-q">{{ item.quadrant }}</text>
              </view>
              <text class="spotlight-title">{{ item.title }}</text>
              <view v-if="item.firstStep" class="spotlight-step">
                <text>▸ {{ item.firstStep }}</text>
              </view>
              <view class="spotlight-actions">
                <button
                  class="pill-btn pill-btn--primary spotlight-go tap-scale"
                  @tap.stop="openFocus(item)"
                >
                  <wd-icon name="clock" size="15px" color="#ffffff" />
                  先做 2 分钟
                </button>
              </view>
            </view>
          </template>
        </FanCardDeck>

        <view v-else class="spotlight-card">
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
      </view>

      <view v-else class="bento-card empty-box">
        <text>今天没有待办了。点击底部「+」速记或用 AI 拆解一条新任务吧。</text>
      </view>

      <!-- 逾期分组（休整模式下默认柔和隐藏，点击可展开） -->
      <view v-if="overdueRest.length > 0 && (!isRestDay || showOverdueInRest)">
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
    </SecondFloorContainer>

    <CustomTabBar current="today" />
    <AppOverlays @changed="load" />
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onPageScroll, onShow } from '@dcloudio/uni-app'
import { luminaApi } from '@/api/lumina'
import type { MorningBriefing, Task } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useTaskStore } from '@/stores/tasks'
import { useUiStore } from '@/stores/ui'
import { formatCnDate, todayInShanghai } from '@/utils/dates'
import AmbientGlow from '@/components/AmbientGlow.vue'
import SecondFloorContainer from '@/components/SecondFloorContainer.vue'
import FanCardDeck from '@/components/FanCardDeck.vue'
import MorningBriefingCard from '@/components/MorningBriefingCard.vue'
import TopNavBar from '@/components/TopNavBar.vue'
import CustomTabBar from '@/components/CustomTabBar.vue'
import TaskCard from '@/components/TaskCard.vue'
import AppOverlays from '@/components/AppOverlays.vue'

const auth = useAuthStore()
const taskStore = useTaskStore()
const ui = useUiStore()
const skippedIds = ref<number[]>([])
const weekFocusMinutes = ref(0)
const deckMode = ref(false)
const deckTopTask = ref<Task | null>(null)
const pageScrollTop = ref(0)
const isRestDay = ref(false)
const restBusy = ref(false)
const showOverdueInRest = ref(false)
const morningBriefing = ref<MorningBriefing | null>(null)
const secondFloorRef = ref<InstanceType<typeof SecondFloorContainer> | null>(null)

onPageScroll((e) => {
  pageScrollTop.value = e.scrollTop
})

const todayKey = computed(() => todayInShanghai())
const todayLabel = computed(() => formatCnDate(todayKey.value))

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
  luminaApi
    .restDay(todayInShanghai())
    .then((res) => {
      isRestDay.value = Boolean(res.active)
    })
    .catch(() => {
      isRestDay.value = false
    })
  luminaApi
    .getMorningBriefing(todayInShanghai())
    .then((res) => {
      morningBriefing.value = res
    })
    .catch(() => {
      // ignore cache read error
    })
}

async function toggleRestDay() {
  if (restBusy.value) return
  restBusy.value = true
  const today = todayInShanghai()
  try {
    if (isRestDay.value) {
      await luminaApi.disableRestDay(today)
      isRestDay.value = false
      uni.showToast({ title: '已结束今日休整', icon: 'none' })
    } else {
      await luminaApi.enableRestDay(today, '护眼休息，放松充电')
      isRestDay.value = true
      showOverdueInRest.value = false
      uni.showToast({ title: '已开启今日休整模式', icon: 'none' })
    }
  } catch {
    uni.showToast({ title: '切换失败，请重试', icon: 'none' })
  } finally {
    restBusy.value = false
  }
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

function reasonOf(task: Task): string {
  if (overdueList.value.some((t) => t.id === task.id)) return '已逾期'
  if (todayList.value.some((t) => t.id === task.id)) return '今天计划'
  return '优先推进'
}

const nextReason = computed(() =>
  nextTask.value ? reasonOf(nextTask.value) : '',
)

const ambientTone = computed<'Q1' | 'Q2' | 'Q3' | 'Q4' | 'neutral'>(() => {
  if (isRestDay.value) return 'Q4'
  const active = deckMode.value ? (deckTopTask.value ?? nextTask.value) : nextTask.value
  return active?.quadrant ?? 'neutral'
})

function onDeckChange(task: Task) {
  deckTopTask.value = task
}

function openSecondFloor() {
  secondFloorRef.value?.openFloor()
}

function launchSecondFloorFocus(close: () => void) {
  close()
  if (nextTask.value) {
    openFocus(nextTask.value)
  }
}

function launchSecondFloorAi(close: () => void) {
  close()
  ui.openCapture('Q2')
}

function launchSecondFloorReview(close: () => void) {
  close()
  goReview()
}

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

.floor-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 5px 10px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--ai-border);
  font-size: 11.5px;
  font-weight: 700;
  color: var(--ai-accent);
  cursor: pointer;
}

.focus-stage {
  margin-bottom: 4px;
}

.stage-mode-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  padding: 0 2px;
}

.stage-mode-bar__label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
}

.stage-mode-switch {
  display: inline-flex;
  padding: 2px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  border: 1px solid var(--border-hair);
}

.stage-mode-pill {
  padding: 3px 10px;
  border-radius: var(--radius-pill);
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background 180ms ease, color 180ms ease;
}

.stage-mode-pill.is-on {
  background: var(--bg-card);
  color: var(--brand);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
}

.fan-task-card {
  padding: 18px;
  background: linear-gradient(145deg, var(--bg-card) 0%, var(--brand-soft) 100%);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* 二楼静室内容样式 */
.sanctuary-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin: auto 0;
  padding: 18px 0;
}

.sanctuary-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
}

.breath-ring {
  width: 118px;
  height: 118px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(
    circle,
    rgba(99, 102, 241, 0.16) 0%,
    rgba(59, 111, 245, 0.06) 62%,
    transparent 74%
  );
  animation: sf-breathe 6s ease-in-out infinite;
}

.breath-ring.is-calm {
  animation: none;
}

@keyframes sf-breathe {
  0%,
  100% {
    transform: scale(0.95);
    opacity: 0.86;
  }
  50% {
    transform: scale(1.06);
    opacity: 1;
  }
}

.breath-ring__core {
  width: 90px;
  height: 90px;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--ai-border);
  box-shadow: 0 8px 24px rgba(79, 70, 229, 0.14);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
}

.breath-ring__num {
  font-size: 20px;
  font-weight: 800;
  color: var(--ai-accent);
  line-height: 1;
}

.breath-ring__sub {
  font-size: 10px;
  color: var(--text-muted);
  white-space: nowrap;
}

.sanctuary-title {
  font-size: 19px;
  font-weight: 800;
  color: var(--text-primary);
}

.sanctuary-desc {
  font-size: 13px;
  color: var(--text-secondary);
  max-width: 280px;
}

.sanctuary-task {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sanctuary-task__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sanctuary-task__title {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-primary);
}

.sanctuary-task__step {
  font-size: 12.5px;
  color: var(--text-secondary);
  padding: 6px 10px;
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
}

.sanctuary-cta {
  width: 100%;
  margin-top: 4px;
}

.sanctuary-quick-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.sanctuary-tile {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  cursor: pointer;
}

.sanctuary-tile__title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-primary);
}

.sanctuary-tile__sub {
  font-size: 11.5px;
  color: var(--text-muted);
}

.rest-pill {
  padding: 5px 10px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-secondary);
  cursor: pointer;
}

.rest-pill.is-on {
  background: var(--success-soft);
  border-color: rgba(16, 185, 129, 0.35);
  color: var(--success);
}

.rest-banner {
  margin-bottom: 12px;
  padding: 13px 15px;
  border-radius: var(--radius-card);
  background: var(--success-soft);
  border: 1px solid rgba(16, 185, 129, 0.28);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rest-banner__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.rest-banner__right {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.rest-banner__title {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--success);
}

.rest-banner__end {
  font-size: 12px;
  color: var(--text-muted);
  cursor: pointer;
}

.rest-banner__desc {
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--text-secondary);
}

.rest-banner__toggle {
  font-size: 12px;
  font-weight: 600;
  color: var(--success);
  margin-top: 2px;
  cursor: pointer;
}
</style>
