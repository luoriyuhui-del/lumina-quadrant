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
                <text class="breath-ring__num editorial-title num">2m</text>
                <text class="breath-ring__sub">深呼吸 · 放松</text>
              </view>
            </view>
            <text class="sanctuary-title editorial-title">把注意力收回到眼前的 1 件事</text>
            <text class="sanctuary-desc">
              先启动 2 分钟就够了——最难的从来不是做完，而是开始。
            </text>
          </view>

          <view v-if="nextTask" class="bento-card sanctuary-task">
            <view class="sanctuary-task__top">
              <text class="spotlight-eyebrow">推荐立即开启</text>
              <text class="spotlight-q">{{ nextTask.quadrant }}</text>
            </view>
            <text class="sanctuary-task__title editorial-title">{{ nextTask.title }}</text>
            <view v-if="nextTask.firstStep" class="sanctuary-task__step">
              <text>{{ nextTask.firstStep }}</text>
            </view>
            <button
              class="pill-btn pill-btn--primary sanctuary-cta tap-scale"
              @tap="launchSecondFloorFocus(close)"
            >
              <wd-icon name="clock" size="15px" color="var(--brand-ink)" />
              立刻开启 2 分钟闪电专注
            </button>
          </view>

          <view class="sanctuary-quick-grid">
            <view
              class="bento-card sanctuary-tile tap-scale"
              @tap="launchSecondFloorAi(close)"
            >
              <wd-icon name="star-on" size="17px" color="var(--ai-accent)" />
              <text class="sanctuary-tile__title">AI 闪念拆解</text>
              <text class="sanctuary-tile__sub">一句话分象限与微步</text>
            </view>
            <view
              class="bento-card sanctuary-tile tap-scale"
              @tap="launchSecondFloorReview(close)"
            >
              <wd-icon name="edit-outline" size="17px" color="var(--brand)" />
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
            <view class="rest-pill__dot" />
            <text>{{ isRestDay ? '休整中' : '休整' }}</text>
          </view>
        </template>
      </TopNavBar>

      <view class="page-body">
        <!-- 今日休整模式单行柔和条 -->
        <view v-if="isRestDay" class="rest-banner">
          <text class="rest-banner__title">今日休整中 · 放缓节奏</text>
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

        <!-- 极简单行进度摘要条（释放首屏空间给真正主角与任务清单） -->
        <view class="summary-strip bento-card">
          <view class="summary-strip__left">
            <text class="summary-strip__label">今日推进</text>
            <text class="summary-strip__val num">
              {{ doneTodayCount }}<text class="summary-strip__den">/{{ totalTodayScope }}</text>
            </text>
            <view class="summary-strip__track">
              <view class="summary-strip__fill" :style="{ width: `${todayProgressPct}%` }" />
            </view>
          </view>
          <view class="summary-strip__divider" />
          <view class="summary-strip__right" @tap="openSecondFloor">
            <text class="summary-strip__focus num">7日 {{ weekFocusMinutes }}m</text>
            <text v-if="overdueList.length > 0 && !isRestDay" class="summary-strip__warn num">
              {{ overdueList.length }} 逾期
            </text>
          </view>
        </view>

        <!-- 离线待同步纸页条（仅存在离线速记时出现） -->
        <view v-if="offlineCount > 0" class="offline-strip ai-card">
          <text class="offline-strip__text">{{ offlineCount }} 条离线速记待入格</text>
          <text class="offline-strip__btn tap-scale" @tap="flushOfflineNow">
            {{ flushingOffline ? '同步中…' : '立即同步' }}
          </text>
        </view>

        <!-- 数据加载失败提示（支持无数据整块报错与有数据顶部重试条） -->
        <view v-if="taskStore.error" class="bento-card state-box state-box--error">
          <text class="state-box__msg">{{ taskStore.error }}</text>
          <text class="state-box__retry tap-scale" @tap="load">重新加载</text>
        </view>

        <!-- 首次加载态 -->
        <view v-if="taskStore.loading && !taskStore.loaded" class="bento-card state-box">
          <text class="state-box__msg">正在读取今日任务…</text>
        </view>

        <template v-else-if="taskStore.loaded || !taskStore.error">
          <!-- AI 晨间减法简报（纸页眉批风格） -->
        <MorningBriefingCard
          :date="todayKey"
          :briefing="morningBriefing"
          :tasks="taskStore.allTasks"
          @updated="morningBriefing = $event"
          @focus="openFocus"
          @changed="load"
        />

        <!-- 唯一视觉主角：当前聚焦卡 / 扇形叠卡 -->
        <view v-if="nextTask" class="focus-stage">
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
              <view class="fan-task-card" :class="`spotlight-card--${item.quadrant}`">
                <view class="spotlight-card__top">
                  <view class="spotlight-meta">
                    <text class="spotlight-q" :class="`spotlight-q--${item.quadrant}`">
                      {{ item.quadrant }}
                    </text>
                    <text class="spotlight-eyebrow">左右划卡 · {{ reasonOf(item) }}</text>
                  </view>
                  <text class="mode-link tap-scale" @tap.stop="deckMode = false">切回单卡</text>
                </view>
                <text class="spotlight-title editorial-title">{{ item.title }}</text>
                <view v-if="item.firstStep" class="spotlight-step">
                  <text>{{ item.firstStep }}</text>
                </view>
                <view class="spotlight-actions">
                  <button
                    class="pill-btn pill-btn--primary spotlight-go tap-scale"
                    @tap.stop="openFocus(item)"
                  >
                    <wd-icon name="clock" size="14px" color="var(--brand-ink)" />
                    先做 2 分钟
                  </button>
                </view>
              </view>
            </template>
          </FanCardDeck>

          <view
            v-else
            class="spotlight-card bento-card"
            :class="`spotlight-card--${nextTask.quadrant}`"
          >
            <view class="spotlight-card__top">
              <view class="spotlight-meta">
                <text class="spotlight-q" :class="`spotlight-q--${nextTask.quadrant}`">
                  {{ nextTask.quadrant }}
                </text>
                <text class="spotlight-eyebrow">先做这一件 · {{ nextReason }}</text>
              </view>
              <text
                v-if="candidates.length > 1"
                class="mode-link tap-scale"
                @tap="deckMode = true"
              >
                叠卡
              </text>
            </view>
            <text class="spotlight-title editorial-title">{{ nextTask.title }}</text>
            <view v-if="nextTask.firstStep" class="spotlight-step">
              <text>{{ nextTask.firstStep }}</text>
            </view>
            <view class="spotlight-actions">
              <button
                class="pill-btn pill-btn--primary spotlight-go tap-scale"
                @tap="openFocus(nextTask)"
              >
                <wd-icon name="clock" size="14px" color="var(--brand-ink)" />
                先做 2 分钟
              </button>
              <button
                v-if="candidates.length > 1"
                class="pill-btn pill-btn--soft spotlight-swap tap-scale"
                @tap="swapNext"
              >
                换一件
              </button>
            </view>
          </view>
        </view>

        <view v-else class="bento-card empty-box">
          <text>今天没有待办了。点击底部「+」速记或语音拆解一条新任务吧。</text>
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
        </template>
      </view>
    </SecondFloorContainer>

    <CustomTabBar current="today" />
    <AppOverlays @changed="load" />
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { onHide, onPageScroll, onShow } from '@dcloudio/uni-app'
import { ApiError, isMpNetworkError } from '@/api/http'
import { luminaApi } from '@/api/lumina'
import type { MorningBriefing, Task } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useTaskStore } from '@/stores/tasks'
import { useUiStore } from '@/stores/ui'
import { formatCnDate, todayInShanghai } from '@/utils/dates'
import {
  flushMpOfflineOutbox,
  listMpOfflineTasks,
  subscribeMpOutbox,
} from '@/utils/offlineOutbox'
import {
  startMpRealtimeSync,
  stopMpRealtimeSync,
  subscribeMpSyncRefresh,
} from '@/utils/realtimeSync'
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
const offlineCount = ref(0)
const flushingOffline = ref(false)
let unsubSync: (() => void) | null = null
let unsubOutbox: (() => void) | null = null

function refreshOfflineCount() {
  offlineCount.value = listMpOfflineTasks(auth.user?.id).length
}

async function flushOfflineNow() {
  const uid = auth.user?.id
  if (!uid || flushingOffline.value) return
  flushingOffline.value = true
  try {
    const res = await flushMpOfflineOutbox(
      uid,
      (payload, idempotencyKey) =>
        luminaApi.createTask(payload, { idempotencyKey }),
      isMpNetworkError,
      (reason) => reason instanceof ApiError && reason.status === 401,
    )
    refreshOfflineCount()
    if (res.synced > 0) {
      uni.showToast({ title: `已同步 ${res.synced} 条离线速记`, icon: 'none' })
      await load()
    }
  } finally {
    flushingOffline.value = false
  }
}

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
  refreshOfflineCount()
  if (auth.user?.id) {
    startMpRealtimeSync(auth.user.id)
  }
  const refreshed = await taskStore.refreshAll()
  if (!refreshed) return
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
    .catch(() => {
      // 错误已在 taskStore.error 展示，绝不阻断离线队列同步
    })
    .finally(() => {
      if (offlineCount.value > 0) {
        void flushOfflineNow()
      }
    })
  if (!unsubSync) {
    unsubSync = subscribeMpSyncRefresh(() => {
      void load()
    })
  }
  if (!unsubOutbox) {
    unsubOutbox = subscribeMpOutbox(refreshOfflineCount)
  }
})

onHide(() => {
  unsubSync?.()
  unsubSync = null
  unsubOutbox?.()
  unsubOutbox = null
})

onUnmounted(() => {
  unsubSync?.()
  unsubSync = null
  unsubOutbox?.()
  unsubOutbox = null
  stopMpRealtimeSync()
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
  if (todayList.value.some((t) => t.id === task.id)) return '今日计划'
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
.rest-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  cursor: pointer;
}

.rest-pill__dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--text-muted);
}

.rest-pill.is-on {
  background: var(--success-soft);
  border-color: var(--success-border);
  color: var(--success);
}

.rest-pill.is-on .rest-pill__dot {
  background: var(--success);
}

.rest-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 13px;
  margin-bottom: 10px;
  border-radius: var(--radius-md);
  background: var(--success-soft);
  border: 1px solid var(--success-border);
}

.rest-banner__title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--success);
}

.rest-banner__right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.rest-banner__toggle,
.rest-banner__end {
  font-size: 12px;
  font-weight: 600;
  color: var(--success);
  cursor: pointer;
}

/* 单行精致进度摘要条 */
.summary-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  margin-bottom: 10px;
}

.summary-strip__left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
}

.summary-strip__label {
  font-size: 12px;
  color: var(--text-muted);
  white-space: nowrap;
}

.summary-strip__val {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
  white-space: nowrap;
}

.summary-strip__den {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
}

.summary-strip__track {
  flex: 1;
  min-width: 44px;
  max-width: 88px;
  height: 4px;
  border-radius: 999px;
  background: var(--bg-subtle);
  overflow: hidden;
}

.summary-strip__fill {
  height: 100%;
  border-radius: 999px;
  background: var(--brand);
  transition: width 260ms ease;
}

.summary-strip__divider {
  width: 1px;
  height: 14px;
  background: var(--border-hair);
  flex-shrink: 0;
}

.summary-strip__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  cursor: pointer;
}

.summary-strip__focus {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}

.summary-strip__warn {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--danger);
}

.offline-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 13px;
  margin-bottom: 10px;
}

.offline-strip__text {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary);
}

.offline-strip__btn {
  font-size: 12px;
  font-weight: 700;
  color: var(--ai-accent);
  cursor: pointer;
}

/* 焦点主卡（整页唯一主角） */
.focus-stage {
  margin-bottom: 4px;
}

.spotlight-card,
.fan-task-card {
  position: relative;
  padding: 16px;
  border-radius: var(--radius-card);
  background: var(--bg-card);
  border: 1px solid var(--border-strong);
  border-top-width: 2.5px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.spotlight-card--Q1 {
  border-top-color: var(--q1);
}
.spotlight-card--Q2 {
  border-top-color: var(--q2);
}
.spotlight-card--Q3 {
  border-top-color: var(--q3);
}
.spotlight-card--Q4 {
  border-top-color: var(--q4);
}

.spotlight-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.spotlight-meta {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.spotlight-q {
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 800;
  flex-shrink: 0;
}

.spotlight-q--Q1 {
  background: var(--q1-bg);
  color: var(--q1);
}
.spotlight-q--Q2 {
  background: var(--q2-bg);
  color: var(--q2);
}
.spotlight-q--Q3 {
  background: var(--q3-bg);
  color: var(--q3);
}
.spotlight-q--Q4 {
  background: var(--q4-bg);
  color: var(--q4);
}

.spotlight-eyebrow {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
}

.mode-link {
  font-size: 12px;
  font-weight: 600;
  color: var(--brand);
  padding: 2px 6px;
  flex-shrink: 0;
  cursor: pointer;
}

.spotlight-title {
  font-size: 18px;
  color: var(--text-primary);
  line-height: 1.4;
}

.spotlight-step {
  padding-left: 10px;
  border-left: 2px solid var(--brand-border);
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.45;
}

.spotlight-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}

.spotlight-go {
  flex: 1;
  min-height: 42px;
}

.spotlight-swap {
  min-height: 42px;
  padding: 0 14px;
}

.section-title--danger {
  color: var(--danger);
}

/* 二楼静室 */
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
  width: 116px;
  height: 116px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(
    circle,
    var(--ai-surface) 0%,
    rgba(124, 86, 40, 0.04) 62%,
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
  width: 88px;
  height: 88px;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--ai-border);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
}

.breath-ring__num {
  font-size: 20px;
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
  gap: 10px;
}

.sanctuary-task__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sanctuary-task__title {
  font-size: 16.5px;
  color: var(--text-primary);
}

.sanctuary-task__step {
  padding-left: 10px;
  border-left: 2px solid var(--border-strong);
  font-size: 12.5px;
  color: var(--text-secondary);
}

.sanctuary-cta {
  width: 100%;
  margin-top: 2px;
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
  gap: 5px;
  cursor: pointer;
}

.sanctuary-tile__title {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text-primary);
}

.sanctuary-tile__sub {
  font-size: 11.5px;
  color: var(--text-muted);
}
</style>
