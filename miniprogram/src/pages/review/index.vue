<template>
  <view class="page-shell" :class="{ 'theme-dark': ui.dark, 'theme-calm': ui.calmMode }">
    <AmbientGlow :tone="streaming ? 'ai' : 'neutral'" :calm="ui.calmMode" />
    <TopNavBar :title="mode === 'daily' ? '每日复盘' : '每周复盘'" subtitle="日周反思">
      <template #right>
        <view class="seg-mini">
          <view
            class="seg-mini__item"
            :class="{ 'is-on': mode === 'daily' }"
            @tap="switchMode('daily')"
          >
            日
          </view>
          <view
            class="seg-mini__item"
            :class="{ 'is-on': mode === 'weekly' }"
            @tap="switchMode('weekly')"
          >
            周
          </view>
        </view>
      </template>
    </TopNavBar>

    <view class="page-body">
      <!-- 日期步进条 -->
      <view class="bento-card date-bar">
        <view class="date-bar__btn tap-scale" @tap="stepDate(-1)">
          <wd-icon name="arrow-left" size="16px" color="var(--text-primary)" />
        </view>
        <text class="date-bar__label">{{ periodDisplay }}</text>
        <view class="date-bar__btn tap-scale" @tap="stepDate(1)">
          <wd-icon name="arrow-right" size="16px" color="var(--text-primary)" />
        </view>
      </view>

      <!-- 单行四栏编辑部数据条 -->
      <view class="stat-strip bento-card">
        <view class="stat-col">
          <text class="stat-col__val editorial-title num">
            {{ statsCompleted }}/{{ statsPlanned }}
          </text>
          <text class="stat-col__label">{{ mode === 'daily' ? '完成' : '本周' }}</text>
        </view>
        <view class="stat-col">
          <text class="stat-col__val editorial-title num">{{ formatRate(statsRate) }}</text>
          <text class="stat-col__label">完成率</text>
        </view>
        <view class="stat-col">
          <text class="stat-col__val editorial-title num">{{ statsFocus }}m</text>
          <text class="stat-col__label">专注</text>
        </view>
        <view class="stat-col">
          <text class="stat-col__val editorial-title num">
            {{ mode === 'daily' ? `${statsFourth}` : `${statsFourth}天` }}
          </text>
          <text class="stat-col__label">
            {{ mode === 'daily' ? '当前逾期' : '已写复盘' }}
          </text>
        </view>
      </view>

      <!-- 近 5 日复盘记忆扇形翻牌栈（按需展开） -->
      <view v-if="mode === 'daily'" class="history-deck-box">
        <view class="history-deck-head" @tap="toggleHistoryDeck">
          <view class="history-deck-head__left">
            <wd-icon name="layers" size="14px" color="var(--brand)" />
            <text class="history-deck-head__title">近 5 日复盘翻牌回顾</text>
          </view>
          <text class="history-deck-head__toggle">
            {{ historyOpen ? '收起' : '展开翻牌' }}
          </text>
        </view>

        <view v-if="historyOpen" class="history-deck-body">
          <view v-if="historyLoading" class="history-deck-loading">
            <text>正在整理近 5 日复盘卡片…</text>
          </view>
          <FanCardDeck
            v-else-if="recentReviews.length > 0"
            :items="recentReviews"
            key-field="date"
            left-label="下一张"
            right-label="去这天"
            left-hint="← 下一天"
            right-hint="打开编辑 →"
            :calm="ui.calmMode"
            @swipe-right="jumpToReviewDate"
          >
            <template #default="{ item }">
              <view class="history-card" @tap.stop="jumpToReviewDate(item)">
                <view class="history-card__top">
                  <text class="history-card__date">{{ formatCnDate(item.date) }}</text>
                  <text class="history-card__rate num">
                    完成 {{ item.statistics.completedCount }}/{{ item.statistics.plannedCount }}
                  </text>
                </view>
                <text class="history-card__excerpt">
                  {{
                    item.wentWell ||
                    item.tomorrowImprovement ||
                    item.obstacles ||
                    '这一天还没有写下文字复盘，点卡片随时补记。'
                  }}
                </text>
                <view class="history-card__foot">
                  <text class="history-card__focus num">
                    专注 {{ item.statistics.focusMinutes }} 分钟
                  </text>
                  <text class="history-card__go">点击切到此日 →</text>
                </view>
              </view>
            </template>
          </FanCardDeck>
        </view>
      </view>

      <!-- Soft Aurora AI 流式复盘卡片 -->
      <view class="ai-card ai-panel" :class="{ 'ai-conic-glow': streaming }">
        <view class="ai-panel__head">
          <view class="ai-panel__title">
            <wd-icon name="star-on" size="14px" color="var(--ai-accent)" />
            <text>
              {{ streamMeta?.engineMode === 'LIVE' ? 'AI 流式复盘助手' : 'AI 复盘助手' }}
            </text>
          </view>
          <button
            v-if="streaming"
            class="mini-btn mini-btn--stop"
            @tap="stopStream"
          >
            中止
          </button>
          <button
            v-else
            class="mini-btn mini-btn--ai tap-scale"
            @tap="startStream"
          >
            {{ hasDraft ? '重新生成' : 'AI 生成草稿' }}
          </button>
        </view>

        <text v-if="!streaming && !hasDraft" class="ai-panel__hint">
          基于你的真实完成、逾期与专注数据流式起草，绝不静默覆盖手写内容。
        </text>

        <view v-if="streaming || hasDraft" class="draft-blocks">
          <view v-for="sec in activeSections" :key="sec.key" class="draft-block">
            <text class="draft-block__label">{{ sec.label }}</text>
            <text class="draft-block__text">
              {{ streamSections[sec.key] || (streaming ? '正在整理数据…' : '暂无') }}
            </text>
          </view>

          <view v-if="!streaming && hasDraft" class="draft-actions">
            <button
              v-if="hasManualText"
              class="pill-btn pill-btn--soft draft-act-btn"
              @tap="applyDraft('append')"
            >
              追加到末尾
            </button>
            <button
              class="pill-btn pill-btn--primary draft-act-btn"
              @tap="applyDraft('replace')"
            >
              {{ hasManualText ? '覆盖填入' : '一键填入表单' }}
            </button>
          </view>

          <view
            v-if="streamResult && streamResult.suggestedTasks.length > 0"
            class="suggested-box"
          >
            <text class="suggested-box__title">建议后续行动（自动安排在明天）</text>
            <view
              v-for="task in streamResult.suggestedTasks"
              :key="task.title"
              class="suggested-item"
            >
              <view class="suggested-item__info">
                <text class="suggested-item__name">[{{ task.quadrant }}] {{ task.title }}</text>
                <text v-if="task.firstStep" class="suggested-item__step">
                  ▸ {{ task.firstStep }}
                </text>
              </view>
              <view
                class="adopt-btn tap-scale"
                :class="{ 'is-done': adoptedTitles.includes(task.title) }"
                @tap="adoptSuggested(task)"
              >
                <text>{{ adoptedTitles.includes(task.title) ? '已加入' : '+ 加入' }}</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <!-- 三段圆角书写卡 -->
      <view v-for="sec in activeSections" :key="sec.key" class="bento-card write-card">
        <text class="write-card__label">{{ sec.label }}</text>
        <textarea
          v-model="formValues[sec.key]"
          class="write-card__textarea"
          :placeholder="sec.placeholder"
          placeholder-style="color: #94a3b8; font-size: 14px;"
          :maxlength="1000"
          :cursor-spacing="24"
          :disable-default-padding="true"
          @input="onFieldInput"
        />
      </view>

      <view class="autosave-bar">
        <view class="autosave-dot" :class="`autosave-dot--${autoSaveState}`" />
        <text class="autosave-text">{{ autoSaveLabel }}</text>
      </view>

      <view v-if="clearedBackup" class="undo-strip">
        <text class="undo-strip__text">已清空当前输入内容</text>
        <view class="undo-strip__btn tap-scale" @tap="handleUndoClear">
          <text>撤销恢复</text>
        </view>
      </view>

      <view class="review-action-row">
        <button
          class="pill-btn pill-btn--soft clear-btn tap-scale"
          :disabled="!hasManualText || saving"
          @tap="handleClearForm"
        >
          清空内容
        </button>
        <view class="review-action-row__main">
          <MorphBtn
            :variant="isSynced && autoSaveState !== 'saved' ? 'soft' : 'primary'"
            :status="
              saving
                ? 'loading'
                : autoSaveState === 'error'
                  ? 'error'
                  : autoSaveState === 'saved' && !isDirty
                    ? 'success'
                    : 'idle'
            "
            loading-label="正在保存…"
            success-label="已保存"
            :disabled="isSynced"
            @tap="handleManualSave"
          >
            {{
              isSynced
                ? '已保存'
                : mode === 'daily'
                  ? '保存今日复盘'
                  : '保存本周复盘'
            }}
          </MorphBtn>
        </view>
      </view>

      <!-- Obsidian Markdown 数据主权导出 -->
      <view class="export-row">
        <button class="pill-btn pill-btn--soft export-btn tap-scale" @tap="copyObsidianMd">
          复制 Markdown
        </button>
        <!-- #ifdef H5 -->
        <button class="pill-btn pill-btn--soft export-btn tap-scale" @tap="downloadObsidianMd">
          下载 .md
        </button>
        <!-- #endif -->
      </view>
    </view>

    <CustomTabBar current="review" :before-navigate="handleBeforeTabLeave" />
    <AppOverlays @changed="handleOverlayChanged" />

    <!-- 未保存离开 / 切换 3 按钮编辑部 Modal（同级遮罩分离，兼容微信小程序与 H5） -->
    <view v-if="pendingLeave" class="leave-modal-wrap">
      <view class="leave-modal-backdrop" @tap="cancelPendingLeave" />
      <view class="leave-modal-card">
        <text class="leave-modal__title">{{ leaveModalCopy.title }}</text>
        <text class="leave-modal__desc">{{ leaveModalCopy.detail }}</text>
        <view class="leave-modal__actions">
          <button
            class="pill-btn pill-btn--primary leave-modal__btn"
            :disabled="saving"
            @tap="handleSaveAndLeave"
          >
            {{ saving ? '正在保存…' : leaveModalCopy.saveLabel }}
          </button>
          <button
            class="pill-btn pill-btn--soft leave-modal__btn leave-modal__btn--danger"
            :disabled="saving"
            @tap="handleDiscardAndLeave"
          >
            {{ leaveModalCopy.discardLabel }}
          </button>
          <button
            class="pill-btn pill-btn--soft leave-modal__btn"
            :disabled="saving"
            @tap="cancelPendingLeave"
          >
            {{ leaveModalCopy.cancelLabel }}
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onHide, onShow, onUnload } from '@dcloudio/uni-app'
import { luminaApi } from '@/api/lumina'
import type {
  DailyReview,
  ReviewDraftResult,
  ReviewStreamMeta,
  SuggestedActionTask,
  WeeklyReview,
} from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import {
  formatCnDate,
  formatRate,
  formatShortDate,
  QUADRANT_FLAGS,
  shiftDate,
  todayInShanghai,
  weekStartOf,
} from '@/utils/dates'
import { formatClockTime, throttle } from '@/utils/timing'
import {
  buildDailyReviewMd,
  buildWeeklyReviewMd,
  downloadMdInH5,
} from '@/utils/exporters'
import TopNavBar from '@/components/TopNavBar.vue'
import AmbientGlow from '@/components/AmbientGlow.vue'
import FanCardDeck from '@/components/FanCardDeck.vue'
import CustomTabBar from '@/components/CustomTabBar.vue'
import AppOverlays from '@/components/AppOverlays.vue'
import MorphBtn from '@/components/MorphBtn.vue'

const auth = useAuthStore()
const ui = useUiStore()

const mode = ref<'daily' | 'weekly'>('daily')
const date = ref(todayInShanghai())
const dailyData = ref<DailyReview | null>(null)
const weeklyData = ref<WeeklyReview | null>(null)
const saving = ref(false)
const autoSaveState = ref<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle')
const lastSavedAt = ref('')
const historyOpen = ref(false)
const historyLoading = ref(false)
const recentReviews = ref<DailyReview[]>([])
const isDateRestDay = ref(false)

type PendingLeaveAction =
  | { kind: 'mode'; nextMode: 'daily' | 'weekly' }
  | { kind: 'date'; targetDate: string }
  | { kind: 'tab'; path: string }

interface ClearedBackup {
  mode: 'daily' | 'weekly'
  periodKey: string
  values: Record<string, string>
}

const pendingLeave = ref<PendingLeaveAction | null>(null)
const clearedBackup = ref<ClearedBackup | null>(null)
let undoTimer: ReturnType<typeof setTimeout> | null = null
let loadedPeriodId = ''

const formValues = reactive<Record<string, string>>({
  wentWell: '',
  obstacles: '',
  tomorrowImprovement: '',
  highlights: '',
  blockers: '',
  nextWeekFocus: '',
})

const savedSnapshot = reactive<Record<string, string>>({
  wentWell: '',
  obstacles: '',
  tomorrowImprovement: '',
  highlights: '',
  blockers: '',
  nextWeekFocus: '',
})

const streaming = ref(false)
const streamMeta = ref<ReviewStreamMeta | null>(null)
const streamSections = reactive<Record<string, string>>({})
const streamResult = ref<ReviewDraftResult | null>(null)
const adoptedTitles = ref<string[]>([])
const adoptingSet = new Set<string>()
let abortStream: (() => void) | null = null

const dailySections = [
  { key: 'wentWell', label: '做得好', placeholder: '今天推进了哪件重要的事？' },
  { key: 'obstacles', label: '问题或阻碍', placeholder: '是什么打断了节奏或拖住了你？' },
  { key: 'tomorrowImprovement', label: '明日改进', placeholder: '明天只做哪一个具体调整？' },
]

const weeklySections = [
  { key: 'highlights', label: '本周亮点', placeholder: '这周最有价值的核心进展是什么？' },
  { key: 'blockers', label: '主要阻塞与消耗', placeholder: '哪类杂事或拖延占用了最多精力？' },
  { key: 'nextWeekFocus', label: '下周核心聚焦', placeholder: '下周要死守的 1-2 个重点方向？' },
]

const activeSections = computed(() =>
  mode.value === 'daily' ? dailySections : weeklySections,
)

const weekStart = computed(() => weekStartOf(date.value))
const periodDisplay = computed(() => {
  if (mode.value === 'daily') return formatCnDate(date.value)
  const end = shiftDate(weekStart.value, 6)
  return `${formatShortDate(weekStart.value)} - ${formatShortDate(end)}`
})

const statsPlanned = computed(() =>
  mode.value === 'daily'
    ? (dailyData.value?.statistics.plannedCount ?? 0)
    : (weeklyData.value?.statistics.plannedCount ?? 0),
)
const statsCompleted = computed(() =>
  mode.value === 'daily'
    ? (dailyData.value?.statistics.completedCount ?? 0)
    : (weeklyData.value?.statistics.completedCount ?? 0),
)
const statsRate = computed(() =>
  mode.value === 'daily'
    ? (dailyData.value?.statistics.completionRate ?? null)
    : (weeklyData.value?.statistics.completionRate ?? null),
)
const statsFocus = computed(() =>
  mode.value === 'daily'
    ? (dailyData.value?.statistics.focusMinutes ?? 0)
    : (weeklyData.value?.statistics.totalFocusMinutes ?? 0),
)
const statsFourth = computed(() =>
  mode.value === 'daily'
    ? (dailyData.value?.statistics.overdueCount ?? 0)
    : (weeklyData.value?.statistics.reviewedDays ?? 0),
)

const hasDraft = computed(
  () =>
    activeSections.value.some((s) => (streamSections[s.key] ?? '').trim().length > 0) ||
    streamResult.value !== null,
)

const hasManualText = computed(() =>
  activeSections.value.some((s) => (formValues[s.key] ?? '').trim().length > 0),
)

const isDirty = computed(() =>
  activeSections.value.some(
    (s) => (formValues[s.key] ?? '').trim() !== (savedSnapshot[s.key] ?? '').trim(),
  ),
)

const isSavedOnServer = computed(() =>
  mode.value === 'daily'
    ? Boolean(dailyData.value?.exists)
    : Boolean(weeklyData.value?.exists),
)

const isSynced = computed(
  () => isSavedOnServer.value && !isDirty.value && autoSaveState.value !== 'error',
)

const activePeriodKey = computed(() =>
  mode.value === 'daily' ? date.value : weekStart.value,
)

const leaveModalCopy = computed(() => {
  const kind = pendingLeave.value?.kind
  if (kind === 'mode') {
    return {
      title: '复盘尚未保存，确定切换视图吗？',
      detail: '当前表单还有未保存的修改。你可以直接保存并切换，或放弃本次修改。',
      saveLabel: '保存并切换',
      discardLabel: '放弃并切换',
      cancelLabel: '继续编辑',
    }
  }
  if (kind === 'date') {
    return {
      title: '复盘尚未保存，确定切换日期吗？',
      detail: '当前表单还有未保存的修改。你可以直接保存并切换，或放弃本次修改。',
      saveLabel: '保存并切换',
      discardLabel: '放弃并切换',
      cancelLabel: '继续编辑',
    }
  }
  return {
    title: '复盘尚未保存，确定离开吗？',
    detail: '当前表单还有未保存的修改。你可以直接保存并离开，或放弃本次修改。',
    saveLabel: '保存并离开',
    discardLabel: '放弃并离开',
    cancelLabel: '留在此页',
  }
})

function draftStorageKey(
  targetMode: 'daily' | 'weekly' = mode.value,
  targetPeriod: string = activePeriodKey.value,
): string {
  const uid = auth.user?.id ?? 'anon'
  return `lumina_review_draft:${uid}:${targetMode}:${targetPeriod}`
}

function saveLocalDraft() {
  try {
    const payload: Record<string, string> = {}
    for (const sec of activeSections.value) {
      payload[sec.key] = formValues[sec.key] ?? ''
    }
    uni.setStorageSync(draftStorageKey(), JSON.stringify(payload))
  } catch {
    /* ignore storage quota errors */
  }
}

function clearLocalDraft(
  targetMode: 'daily' | 'weekly' = mode.value,
  targetPeriod: string = activePeriodKey.value,
) {
  try {
    uni.removeStorageSync(draftStorageKey(targetMode, targetPeriod))
  } catch {
    /* ignore */
  }
}

function readLocalDraft(
  targetMode: 'daily' | 'weekly',
  targetPeriod: string,
): Record<string, string> | null {
  try {
    const raw = uni.getStorageSync(draftStorageKey(targetMode, targetPeriod))
    if (typeof raw !== 'string' || !raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return null
    return parsed as Record<string, string>
  } catch {
    return null
  }
}

function clearUndoBackup() {
  clearedBackup.value = null
  if (undoTimer !== null) {
    clearTimeout(undoTimer)
    undoTimer = null
  }
}

const autoSaveLabel = computed(() => {
  if (saving.value) return '正在保存…'
  if (autoSaveState.value === 'error') return '保存失败，请点击下方按钮重试'
  if (isDirty.value) return '有未保存修改，写完后请点击保存'
  if (autoSaveState.value === 'saved' && lastSavedAt.value) {
    return `已于 ${lastSavedAt.value} 保存`
  }
  return isSavedOnServer.value ? '当前内容已与服务器同步' : '写完后点击下方按钮保存'
})

function onFieldInput() {
  clearUndoBackup()
  autoSaveState.value = isDirty.value ? 'pending' : 'idle'
}

function resetStreamState() {
  abortStream?.()
  abortStream = null
  streaming.value = false
  streamMeta.value = null
  streamResult.value = null
  adoptedTitles.value = []
  Object.keys(streamSections).forEach((k) => {
    streamSections[k] = ''
  })
}

async function load(forceReset = false) {
  const ok = await auth.ensureAuthenticated()
  if (!ok) return
  const targetMode = mode.value
  const targetPeriod = targetMode === 'daily' ? date.value : weekStart.value
  const periodId = `${targetMode}:${targetPeriod}`
  const preserveUnsaved = !forceReset && loadedPeriodId === periodId && isDirty.value

  if (!preserveUnsaved) {
    clearUndoBackup()
    resetStreamState()
    autoSaveState.value = 'idle'
  }

  if (targetMode === 'daily') {
    const [res, rest] = await Promise.all([
      luminaApi.dailyReview(date.value),
      luminaApi.restDay(date.value).catch(() => null),
    ])
    if (mode.value !== 'daily' || date.value !== targetPeriod) return
    dailyData.value = res
    isDateRestDay.value = Boolean(rest?.active)
    savedSnapshot.wentWell = res.wentWell ?? ''
    savedSnapshot.obstacles = res.obstacles ?? ''
    savedSnapshot.tomorrowImprovement = res.tomorrowImprovement ?? ''
    if (!preserveUnsaved) {
      formValues.wentWell = savedSnapshot.wentWell
      formValues.obstacles = savedSnapshot.obstacles
      formValues.tomorrowImprovement = savedSnapshot.tomorrowImprovement
    }
  } else {
    const res = await luminaApi.weeklyReview(weekStart.value)
    if (mode.value !== 'weekly' || weekStart.value !== targetPeriod) return
    weeklyData.value = res
    savedSnapshot.highlights = res.highlights ?? ''
    savedSnapshot.blockers = res.blockers ?? ''
    savedSnapshot.nextWeekFocus = res.nextWeekFocus ?? ''
    if (!preserveUnsaved) {
      formValues.highlights = savedSnapshot.highlights
      formValues.blockers = savedSnapshot.blockers
      formValues.nextWeekFocus = savedSnapshot.nextWeekFocus
    }
  }

  loadedPeriodId = periodId

  // 若先前因切后台 / 返回键暂存了未提交草稿，切回同日/同周时自动无损恢复
  if (!preserveUnsaved) {
    const draft = readLocalDraft(targetMode, targetPeriod)
    if (draft) {
      const sections = targetMode === 'daily' ? dailySections : weeklySections
      const differsFromServer = sections.some(
        (s) => (draft[s.key] ?? '').trim() !== (savedSnapshot[s.key] ?? '').trim(),
      )
      if (differsFromServer) {
        for (const s of sections) {
          formValues[s.key] = draft[s.key] ?? ''
        }
        autoSaveState.value = 'pending'
        uni.showToast({ title: '已恢复未保存的复盘草稿', icon: 'none' })
      } else {
        clearLocalDraft(targetMode, targetPeriod)
      }
    }
  }
}

function handleOverlayChanged() {
  void load(false)
}

// #ifdef H5
function onWindowBeforeUnload(event: BeforeUnloadEvent) {
  if (isDirty.value) {
    saveLocalDraft()
    event.preventDefault()
  }
}
// #endif

onShow(() => {
  // #ifdef H5
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', onWindowBeforeUnload)
  }
  // #endif
  void load(false)
})

onHide(() => {
  // #ifdef H5
  if (typeof window !== 'undefined') {
    window.removeEventListener('beforeunload', onWindowBeforeUnload)
  }
  // #endif
  if (isDirty.value) {
    saveLocalDraft()
  } else {
    clearLocalDraft()
  }
  abortStream?.()
})

onUnload(() => {
  // #ifdef H5
  if (typeof window !== 'undefined') {
    window.removeEventListener('beforeunload', onWindowBeforeUnload)
  }
  // #endif
  clearUndoBackup()
  if (isDirty.value) {
    saveLocalDraft()
  }
  abortStream?.()
})

function executeLeaveAction(action: PendingLeaveAction) {
  clearUndoBackup()
  if (action.kind === 'mode') {
    mode.value = action.nextMode
    void load(true)
    return
  }
  if (action.kind === 'date') {
    date.value = action.targetDate
    historyOpen.value = false
    void load(true)
    return
  }
  uni.reLaunch({ url: action.path })
}

function cancelPendingLeave() {
  if (saving.value) return
  pendingLeave.value = null
}

function handleDiscardAndLeave() {
  if (saving.value) return
  const action = pendingLeave.value
  pendingLeave.value = null
  if (!action) return
  clearLocalDraft()
  executeLeaveAction(action)
}

async function handleSaveAndLeave() {
  const action = pendingLeave.value
  if (!action || saving.value) return
  const ok = await persistReview()
  pendingLeave.value = null
  if (!ok) return
  executeLeaveAction(action)
}

function handleBeforeTabLeave(path: string): boolean {
  if (!isDirty.value) {
    clearLocalDraft()
    return true
  }
  pendingLeave.value = { kind: 'tab', path }
  return false
}

function switchMode(next: 'daily' | 'weekly') {
  if (mode.value === next) return
  if (isDirty.value) {
    pendingLeave.value = { kind: 'mode', nextMode: next }
    return
  }
  mode.value = next
  void load(true)
}

const stepDate = throttle((dir: -1 | 1) => {
  const targetDate = shiftDate(date.value, mode.value === 'daily' ? dir : dir * 7)
  if (isDirty.value) {
    pendingLeave.value = { kind: 'date', targetDate }
    return
  }
  date.value = targetDate
  void load(true)
}, 350)

async function toggleHistoryDeck() {
  historyOpen.value = !historyOpen.value
  if (!historyOpen.value || recentReviews.value.length > 0) return
  historyLoading.value = true
  try {
    const today = todayInShanghai()
    const dates = [0, -1, -2, -3, -4].map((offset) => shiftDate(today, offset))
    const settled = await Promise.all(
      dates.map((d) => luminaApi.dailyReview(d).catch(() => null)),
    )
    recentReviews.value = settled.filter((r): r is DailyReview => r !== null)
  } finally {
    historyLoading.value = false
  }
}

function jumpToReviewDate(item: DailyReview) {
  if (item.date === date.value) {
    historyOpen.value = false
    return
  }
  if (isDirty.value) {
    pendingLeave.value = { kind: 'date', targetDate: item.date }
    return
  }
  date.value = item.date
  historyOpen.value = false
  void load(true)
}

function buildCurrentMd(): { filename: string; content: string } | null {
  if (mode.value === 'daily' && dailyData.value) {
    return {
      filename: `${date.value}-Lumina每日复盘.md`,
      content: buildDailyReviewMd(
        {
          ...dailyData.value,
          wentWell: formValues.wentWell,
          obstacles: formValues.obstacles,
          tomorrowImprovement: formValues.tomorrowImprovement,
        },
        isDateRestDay.value,
      ),
    }
  }
  if (mode.value === 'weekly' && weeklyData.value) {
    return {
      filename: `${weekStart.value}-Lumina每周复盘.md`,
      content: buildWeeklyReviewMd({
        ...weeklyData.value,
        highlights: formValues.highlights,
        blockers: formValues.blockers,
        nextWeekFocus: formValues.nextWeekFocus,
      }),
    }
  }
  return null
}

function copyObsidianMd() {
  const payload = buildCurrentMd()
  if (!payload) return
  uni.setClipboardData({
    data: payload.content,
    success: () => {
      uni.showToast({ title: '已复制 Obsidian Markdown', icon: 'none' })
    },
  })
}

function downloadObsidianMd() {
  const payload = buildCurrentMd()
  if (!payload) {
    uni.showToast({ title: '暂无可导出的复盘内容', icon: 'none' })
    return
  }
  if (downloadMdInH5(payload.filename, payload.content)) {
    uni.showToast({ title: '下载成功，已导出 .md 文件', icon: 'success' })
  } else {
    uni.showToast({ title: '下载失败，请改用复制 Markdown', icon: 'none' })
  }
}

async function startStream() {
  resetStreamState()
  streaming.value = true
  const target = mode.value === 'daily' ? date.value : weekStart.value
  const runner =
    mode.value === 'daily'
      ? luminaApi.streamDailyReview(target, {
          onMeta: (m) => {
            streamMeta.value = m
          },
          onDelta: (sec, text) => {
            streamSections[sec] = (streamSections[sec] ?? '') + text
          },
          onDone: (res) => {
            streamResult.value = res
            Object.entries(res.sections).forEach(([k, v]) => {
              streamSections[k] = v
            })
            uni.showToast({ title: 'AI 复盘草稿已生成', icon: 'none' })
          },
        })
      : luminaApi.streamWeeklyReview(target, {
          onMeta: (m) => {
            streamMeta.value = m
          },
          onDelta: (sec, text) => {
            streamSections[sec] = (streamSections[sec] ?? '') + text
          },
          onDone: (res) => {
            streamResult.value = res
            Object.entries(res.sections).forEach(([k, v]) => {
              streamSections[k] = v
            })
            uni.showToast({ title: 'AI 周复盘草稿已生成', icon: 'none' })
          },
        })

  abortStream = runner.abort
  try {
    await runner.promise
  } catch (err) {
    uni.showToast({
      title: err instanceof Error ? err.message : 'AI 生成失败',
      icon: 'none',
    })
  } finally {
    streaming.value = false
  }
}

function stopStream() {
  abortStream?.()
  streaming.value = false
}

function applyDraft(strategy: 'replace' | 'append') {
  for (const sec of activeSections.value) {
    const incoming = (streamSections[sec.key] ?? '').trim()
    if (!incoming) continue
    if (strategy === 'append' && formValues[sec.key]?.trim()) {
      formValues[sec.key] = `${formValues[sec.key].trim()}\n${incoming}`
    } else {
      formValues[sec.key] = incoming
    }
  }
  uni.showToast({ title: '已填入表单，确认后点击保存', icon: 'none' })
  onFieldInput()
}

async function adoptSuggested(task: SuggestedActionTask) {
  if (adoptedTitles.value.includes(task.title) || adoptingSet.has(task.title)) return
  adoptingSet.add(task.title)
  try {
    await luminaApi.createTask({
      title: task.title,
      notes: null,
      firstStep: task.firstStep || null,
      ...QUADRANT_FLAGS[task.quadrant],
      plannedDate: shiftDate(todayInShanghai(), 1),
      estimateMinutes: task.estimateMinutes,
    })
    adoptedTitles.value = [...adoptedTitles.value, task.title]
    uni.showToast({ title: '已加入明日看板', icon: 'none' })
  } catch (err) {
    uni.showToast({ title: err instanceof Error ? err.message : '加入失败', icon: 'none' })
  } finally {
    adoptingSet.delete(task.title)
  }
}

async function persistReview(): Promise<boolean> {
  if (saving.value) {
    return false
  }
  if (isSynced.value) {
    return true
  }

  const targetMode = mode.value
  const targetDate = date.value
  const targetWeekStart = weekStart.value
  const targetPeriod = targetMode === 'daily' ? targetDate : targetWeekStart
  const payload =
    targetMode === 'daily'
      ? {
          wentWell: formValues.wentWell.trim() || null,
          obstacles: formValues.obstacles.trim() || null,
          tomorrowImprovement: formValues.tomorrowImprovement.trim() || null,
        }
      : {
          highlights: formValues.highlights.trim() || null,
          blockers: formValues.blockers.trim() || null,
          nextWeekFocus: formValues.nextWeekFocus.trim() || null,
        }

  saving.value = true

  try {
    if (targetMode === 'daily') {
      const res = await luminaApi.saveDailyReview(
        targetDate,
        payload as { wentWell: string | null; obstacles: string | null; tomorrowImprovement: string | null },
      )
      clearLocalDraft('daily', targetDate)
      if (mode.value !== 'daily' || date.value !== targetDate) return true
      dailyData.value = res
      savedSnapshot.wentWell = res.wentWell ?? ''
      savedSnapshot.obstacles = res.obstacles ?? ''
      savedSnapshot.tomorrowImprovement = res.tomorrowImprovement ?? ''
    } else {
      const res = await luminaApi.saveWeeklyReview(
        targetWeekStart,
        payload as { highlights: string | null; blockers: string | null; nextWeekFocus: string | null },
      )
      clearLocalDraft('weekly', targetWeekStart)
      if (mode.value !== 'weekly' || weekStart.value !== targetWeekStart) return true
      weeklyData.value = res
      savedSnapshot.highlights = res.highlights ?? ''
      savedSnapshot.blockers = res.blockers ?? ''
      savedSnapshot.nextWeekFocus = res.nextWeekFocus ?? ''
    }
    clearUndoBackup()
    clearLocalDraft(targetMode, targetPeriod)
    lastSavedAt.value = formatClockTime()
    autoSaveState.value = 'saved'
    uni.showToast({
      title: targetMode === 'daily' ? '每日复盘保存成功' : '每周复盘保存成功',
      icon: 'success',
    })
    return true
  } catch (err) {
    autoSaveState.value = 'error'
    uni.showToast({ title: err instanceof Error ? err.message : '保存失败', icon: 'none' })
    return false
  } finally {
    saving.value = false
  }
}

function handleClearForm() {
  if (!hasManualText.value || saving.value) return
  uni.showModal({
    title: mode.value === 'daily' ? '清空当前复盘内容？' : '清空当前周复盘内容？',
    content: '将清空本页三项输入内容，清空后可点击撤销恢复或重新填写。',
    confirmText: '确认清空',
    cancelText: '保留内容',
    confirmColor: '#c2524c',
    success: (res) => {
      if (!res.confirm) return
      const backupValues: Record<string, string> = {}
      for (const sec of activeSections.value) {
        backupValues[sec.key] = formValues[sec.key] ?? ''
        formValues[sec.key] = ''
      }
      clearLocalDraft()
      clearUndoBackup()
      clearedBackup.value = {
        mode: mode.value,
        periodKey: activePeriodKey.value,
        values: backupValues,
      }
      undoTimer = setTimeout(() => {
        clearedBackup.value = null
        undoTimer = null
      }, 6000)
      autoSaveState.value = isDirty.value ? 'pending' : 'idle'
    },
  })
}

function handleUndoClear() {
  const backup = clearedBackup.value
  clearUndoBackup()
  if (!backup) return
  if (backup.mode !== mode.value || backup.periodKey !== activePeriodKey.value) return
  for (const [key, val] of Object.entries(backup.values)) {
    formValues[key] = val
  }
  autoSaveState.value = isDirty.value ? 'pending' : 'idle'
  uni.showToast({ title: '已恢复清空前的复盘内容', icon: 'none' })
}

const handleManualSave = throttle(() => {
  void persistReview()
}, 500)
</script>

<style scoped lang="scss">
.seg-mini {
  display: inline-flex;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
}

.seg-mini__item {
  width: 34px;
  height: 28px;
  border-radius: var(--radius-pill);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-muted);
  cursor: pointer;
}

.seg-mini__item.is-on {
  background: var(--brand);
  color: var(--brand-ink);
}

.date-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  margin-bottom: 10px;
}

.date-bar__btn {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.date-bar__label {
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
}

.stat-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  background: var(--border-hair);
  overflow: hidden;
  margin-bottom: 12px;
}

.stat-col {
  background: var(--bg-card);
  padding: 11px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}

.stat-col__val {
  font-size: 16px;
  color: var(--text-primary);
  line-height: 1.15;
}

.stat-col__label {
  font-size: 11px;
  color: var(--text-muted);
}

.ai-panel {
  padding: 14px;
  margin-bottom: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ai-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ai-panel__title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ai-accent);
}

.ai-panel__hint {
  font-size: 12px;
  color: var(--text-secondary);
}

.mini-btn {
  padding: 0 12px;
  height: 30px;
  line-height: 30px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  font-size: 12px;
  font-weight: 600;
  margin: 0;
  cursor: pointer;
}

.mini-btn--ai {
  background: var(--ai-accent);
  color: var(--ai-ink);
}

.mini-btn--stop {
  background: var(--danger-soft);
  color: var(--danger);
}

.draft-blocks {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.draft-block {
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--bg-card);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.draft-block__label {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--ai-accent);
}

.draft-block__text {
  font-size: 13px;
  line-height: 1.55;
  color: var(--text-primary);
}

.draft-actions {
  display: flex;
  gap: 8px;
  margin-top: 2px;
}

.draft-act-btn {
  flex: 1;
  min-height: 38px;
  font-size: 13px;
}

.suggested-box {
  padding-top: 10px;
  border-top: 1px dashed var(--ai-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.suggested-box__title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}

.suggested-item {
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--bg-card);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.suggested-item__info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.suggested-item__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.suggested-item__step {
  font-size: 11.5px;
  color: var(--text-muted);
}

.adopt-btn {
  flex-shrink: 0;
  padding: 5px 10px;
  border-radius: var(--radius-pill);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.adopt-btn.is-done {
  background: var(--success-soft);
  color: var(--success);
}

.write-card {
  padding: 14px;
  margin-bottom: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.write-card__label {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-secondary);
}

.write-card__textarea {
  width: 100%;
  height: 86px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--input-bg);
  border: 1px solid var(--border-input);
  font-size: 14.5px;
  line-height: 1.55;
  color: var(--text-primary);
}

.autosave-bar {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 4px 8px;
}

.autosave-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--text-muted);
}

.autosave-dot--pending {
  background: var(--warning);
}

.autosave-dot--saving {
  background: var(--brand);
}

.autosave-dot--saved {
  background: var(--success);
}

.autosave-dot--error {
  background: var(--danger);
}

.autosave-text {
  font-size: 12.5px;
  color: var(--text-secondary);
}

.save-btn {
  width: 100%;
  min-height: 46px;
  margin-top: 2px;
}

.history-deck-box {
  margin-bottom: 12px;
}

.history-deck-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-radius: var(--radius-card);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  cursor: pointer;
}

.history-deck-head__left {
  display: flex;
  align-items: center;
  gap: 6px;
}

.history-deck-head__title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-primary);
}

.history-deck-head__toggle {
  font-size: 12px;
  font-weight: 600;
  color: var(--brand);
}

.history-deck-body {
  margin-top: 10px;
}

.history-deck-loading {
  padding: 20px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-muted);
}

.history-card {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--bg-card);
}

.history-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.history-card__date {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-primary);
}

.history-card__rate {
  font-size: 12px;
  font-weight: 600;
  color: var(--brand);
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--brand-soft);
}

.history-card__excerpt {
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 62px;
}

.history-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-muted);
}

.history-card__go {
  color: var(--brand);
  font-weight: 600;
}

.review-action-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.review-action-row__main {
  flex: 1;
  min-width: 0;
}

.clear-btn {
  flex: none;
  min-height: 46px;
  padding: 0 16px;
  font-size: 13.5px;
  color: var(--text-secondary);
}

.clear-btn[disabled] {
  opacity: 0.45;
}

.undo-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 12px;
  margin-bottom: 10px;
  border-radius: var(--radius-card);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  border-left: 2.5px solid var(--brand);
}

.undo-strip__text {
  font-size: 12.5px;
  color: var(--text-secondary);
}

.undo-strip__btn {
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 12px;
  font-weight: 700;
}

.leave-modal-wrap {
  position: fixed;
  inset: 0;
  z-index: 950;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.leave-modal-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(20, 18, 16, 0.56);
}

.leave-modal-card {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 340px;
  padding: 20px 18px 16px;
  border-radius: 16px;
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  box-shadow: var(--shadow-float);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.leave-modal__title {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1.4;
}

.leave-modal__desc {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.55;
}

.leave-modal__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
}

.leave-modal__btn {
  width: 100%;
  min-height: 42px;
  font-size: 13.5px;
}

.leave-modal__btn--danger {
  color: #c2524c;
}

.export-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.export-btn {
  flex: 1;
  min-height: 40px;
  font-size: 13px;
}
</style>
