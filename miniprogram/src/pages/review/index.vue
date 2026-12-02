<template>
  <view class="page-shell" :class="{ 'theme-dark': ui.dark }">
    <TopNavBar :title="mode === 'daily' ? '每日复盘' : '每周复盘'" subtitle="AI Reflection">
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

      <!-- 2×2 Bento 当日/本周统计 -->
      <view class="stat-grid">
        <view class="bento-card stat-mini">
          <text class="stat-mini__label">{{ mode === 'daily' ? '当日完成' : '本周完成' }}</text>
          <text class="stat-mini__val num">
            {{ statsCompleted }} / {{ statsPlanned }}
          </text>
        </view>
        <view class="bento-card stat-mini">
          <text class="stat-mini__label">计划完成率</text>
          <text class="stat-mini__val num">{{ formatRate(statsRate) }}</text>
        </view>
        <view class="bento-card stat-mini">
          <text class="stat-mini__label">专注时长</text>
          <text class="stat-mini__val num">{{ statsFocus }} 分钟</text>
        </view>
        <view class="bento-card stat-mini">
          <text class="stat-mini__label">
            {{ mode === 'daily' ? '当前逾期' : '已写日复盘' }}
          </text>
          <text class="stat-mini__val num">
            {{ mode === 'daily' ? `${statsFourth} 项` : `${statsFourth} 天` }}
          </text>
        </view>
      </view>

      <!-- Soft Aurora AI 流式复盘卡片 -->
      <view class="ai-card ai-panel">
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
          :maxlength="1000"
          auto-height
        />
      </view>

      <button
        class="pill-btn pill-btn--primary save-btn tap-scale"
        :disabled="saving"
        @tap="saveReview"
      >
        {{ saving ? '正在保存…' : mode === 'daily' ? '保存今日复盘' : '保存本周复盘' }}
      </button>
    </view>

    <CustomTabBar current="review" />
    <AppOverlays @changed="load" />
  </view>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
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
import TopNavBar from '@/components/TopNavBar.vue'
import CustomTabBar from '@/components/CustomTabBar.vue'
import AppOverlays from '@/components/AppOverlays.vue'

const auth = useAuthStore()
const ui = useUiStore()

const mode = ref<'daily' | 'weekly'>('daily')
const date = ref(todayInShanghai())
const dailyData = ref<DailyReview | null>(null)
const weeklyData = ref<WeeklyReview | null>(null)
const saving = ref(false)

const formValues = reactive<Record<string, string>>({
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

async function load() {
  const ok = await auth.ensureAuthenticated()
  if (!ok) return
  resetStreamState()
  if (mode.value === 'daily') {
    const res = await luminaApi.dailyReview(date.value)
    dailyData.value = res
    formValues.wentWell = res.wentWell ?? ''
    formValues.obstacles = res.obstacles ?? ''
    formValues.tomorrowImprovement = res.tomorrowImprovement ?? ''
  } else {
    const res = await luminaApi.weeklyReview(weekStart.value)
    weeklyData.value = res
    formValues.highlights = res.highlights ?? ''
    formValues.blockers = res.blockers ?? ''
    formValues.nextWeekFocus = res.nextWeekFocus ?? ''
  }
}

onShow(() => {
  void load()
})

onHide(() => {
  abortStream?.()
})

function switchMode(next: 'daily' | 'weekly') {
  if (mode.value === next) return
  mode.value = next
  void load()
}

function stepDate(dir: -1 | 1) {
  date.value = shiftDate(date.value, mode.value === 'daily' ? dir : dir * 7)
  void load()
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
  uni.showToast({ title: '已填入表单，记得保存', icon: 'none' })
}

async function adoptSuggested(task: SuggestedActionTask) {
  if (adoptedTitles.value.includes(task.title)) return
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
  }
}

async function saveReview() {
  saving.value = true
  try {
    if (mode.value === 'daily') {
      dailyData.value = await luminaApi.saveDailyReview(date.value, {
        wentWell: formValues.wentWell.trim() || null,
        obstacles: formValues.obstacles.trim() || null,
        tomorrowImprovement: formValues.tomorrowImprovement.trim() || null,
      })
    } else {
      weeklyData.value = await luminaApi.saveWeeklyReview(weekStart.value, {
        highlights: formValues.highlights.trim() || null,
        blockers: formValues.blockers.trim() || null,
        nextWeekFocus: formValues.nextWeekFocus.trim() || null,
      })
    }
    uni.showToast({ title: '复盘已保存', icon: 'none' })
  } catch (err) {
    uni.showToast({ title: err instanceof Error ? err.message : '保存失败', icon: 'none' })
  } finally {
    saving.value = false
  }
}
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
  color: #ffffff;
}

.date-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  margin-bottom: 12px;
}

.date-bar__btn {
  width: 34px;
  height: 34px;
  border-radius: 999px;
  background: var(--bg-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.date-bar__label {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
}

.stat-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 14px;
}

.stat-mini {
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.stat-mini__label {
  font-size: 11.5px;
  color: var(--text-muted);
  font-weight: 600;
}

.stat-mini__val {
  font-size: 18px;
  font-weight: 800;
  color: var(--text-primary);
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
  height: 32px;
  line-height: 32px;
  border-radius: var(--radius-pill);
  border: none;
  font-size: 12px;
  font-weight: 600;
  margin: 0;
  cursor: pointer;
}

.mini-btn--ai {
  background: var(--ai-accent);
  color: #ffffff;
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
  min-height: 68px;
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--text-primary);
}

.save-btn {
  width: 100%;
  min-height: 46px;
  margin-top: 6px;
}
</style>
