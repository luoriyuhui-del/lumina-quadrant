<template>
  <view class="focus-shell" :class="{ 'theme-dark': ui.dark, 'theme-calm': ui.calmMode }">
    <view class="focus-top" :style="{ paddingTop: `${statusBarHeight}px` }">
      <view class="back-pill tap-scale" @tap="goBack">
        <wd-icon name="arrow-left" size="18px" color="var(--text-primary)" />
        <text>返回</text>
      </view>
      <text class="focus-q" v-if="task">{{ task.quadrant }} · 沉浸专注</text>
    </view>

    <view class="focus-body">
      <text class="focus-title editorial-title">{{ task?.title || '专注计时' }}</text>
      <view v-if="task?.firstStep" class="focus-step">
        <text>{{ task.firstStep }}</text>
      </view>

      <!-- 大圆环计时器 / 待机旋钮调时 -->
      <view class="ring-wrap">
        <RotaryDial
          v-if="phase === 'idle'"
          :model-value="dialMinutes"
          :min="2"
          :max="90"
          @update:model-value="setCustomMinutes"
        />
        <view
          v-else
          class="ring-outer"
          :class="{ 'ai-conic-glow': phase === 'running' }"
          :style="ringStyle"
        >
          <view class="ring-inner">
            <text class="ring-mode">{{ modeLabel }}</text>
            <text class="ring-time editorial-title num">{{ formattedTime }}</text>
            <text class="ring-sub">
              {{ phase === 'running' ? '保持呼吸，只推进这一小块' : phase === 'done' ? '本轮专注已记录' : '先从两分钟起步' }}
            </text>
          </view>
        </view>
      </view>

      <!-- 档位切换 -->
      <view v-if="phase === 'idle'" class="preset-row">
        <view
          v-for="p in presets"
          :key="p.mode"
          class="preset-chip tap-scale"
          :class="{ 'is-on': selectedPreset.mode === p.mode }"
          @tap="selectPreset(p)"
        >
          <text class="preset-chip__min num">{{ p.minutes }} 分钟</text>
          <text class="preset-chip__tag">{{ p.label }}</text>
        </view>
      </view>

      <!-- 20-20-20 护眼微提醒（专注完成后温和呈现，不阻断任何操作） -->
      <view
        v-if="phase === 'done' && !eyeCareDismissed"
        class="eyecare-card"
        :class="{ 'is-done': eyeCareRemaining <= 0 }"
      >
        <view class="eyecare-card__head">
          <text class="eyecare-card__title">
            {{ eyeCareRemaining <= 0 ? '✓ 护眼远眺已完成' : '🌿 20-20-20 护眼时刻' }}
          </text>
          <text class="eyecare-card__skip" @tap="eyeCareDismissed = true">
            {{ eyeCareRemaining <= 0 ? '收起' : '我已放松' }}
          </text>
        </view>
        <text class="eyecare-card__text">
          {{
            eyeCareRemaining <= 0
              ? '双目已放松，喝口温水再决定下一步吧。'
              : `抬头眺望 6 米外远方 ${eyeCareRemaining} 秒，轻轻眨眨眼缓解眼压。`
          }}
        </text>
        <view v-if="eyeCareRemaining > 0" class="eyecare-card__track">
          <view class="eyecare-card__fill" :style="{ width: `${eyeCarePct}%` }" />
        </view>
      </view>

      <!-- 底部大触控操作区 -->
      <view class="focus-actions">
        <button
          v-if="phase === 'idle'"
          class="pill-btn pill-btn--primary big-btn tap-scale"
          @tap="startTimer"
        >
          开始 {{ dialMinutes }} 分钟专注
        </button>

        <template v-else-if="phase === 'running' || phase === 'paused'">
          <button
            class="pill-btn pill-btn--soft big-btn tap-scale"
            @tap="phase === 'running' ? pauseTimer() : resumeTimer()"
          >
            {{ phase === 'running' ? '暂停一下' : '继续专注' }}
          </button>
          <button
            class="pill-btn pill-btn--primary big-btn tap-scale"
            :disabled="finishing"
            @tap="completeTask"
          >
            {{ finishing ? '正在提交…' : '已完成这项任务' }}
          </button>
        </template>

        <template v-else>
          <button
            class="pill-btn pill-btn--primary big-btn tap-scale"
            :disabled="finishing"
            @tap="completeTask"
          >
            {{ finishing ? '正在提交…' : '标记任务完成' }}
          </button>
          <button
            class="pill-btn pill-btn--soft big-btn tap-scale"
            @tap="startNextFocus"
          >
            乘胜追击 · 再来 25 分钟
          </button>
        </template>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { luminaApi } from '@/api/lumina'
import RotaryDial from '@/components/RotaryDial.vue'
import { useTaskStore } from '@/stores/tasks'
import { useUiStore } from '@/stores/ui'

interface Preset {
  mode: 'warmup' | 'focus' | 'long'
  minutes: number
  label: string
}

interface PersistedFocusClock {
  taskId: number | null
  mode: Preset['mode']
  totalSeconds: number
  remainingSeconds: number
  endAtMs: number | null
  phase: 'running' | 'paused'
  savedAt: number
}

const FOCUS_STORAGE_KEY = 'lumina_mp_focus_clock_v1'
const MAX_RESTORE_AGE_MS = 6 * 60 * 60 * 1000

const presets: Preset[] = [
  { mode: 'warmup', minutes: 2, label: '低阻力起步' },
  { mode: 'focus', minutes: 25, label: '标准专注' },
  { mode: 'long', minutes: 45, label: '深度沉浸' },
]

const taskStore = useTaskStore()
const ui = useUiStore()
const task = computed(() => taskStore.focusTask)
const statusBarHeight = ref(16)

const selectedPreset = ref<Preset>(presets[0])
const dialMinutes = ref(presets[0].minutes)
const totalSeconds = ref(presets[0].minutes * 60)
const remainingSeconds = ref(presets[0].minutes * 60)
const phase = ref<'idle' | 'running' | 'paused' | 'done'>('idle')
const finishing = ref(false)
const eyeCareRemaining = ref(20)
const eyeCareDismissed = ref(false)
let eyeCareEndAtMs: number | null = null
let eyeCareHandle: ReturnType<typeof setInterval> | null = null
let timerHandle: ReturnType<typeof setInterval> | null = null
let endAtMs: number | null = null
let sessionLogged = false

const eyeCarePct = computed(() =>
  Math.min(100, Math.round(((20 - eyeCareRemaining.value) / 20) * 100)),
)

function stopEyeCare() {
  if (eyeCareHandle !== null) {
    clearInterval(eyeCareHandle)
    eyeCareHandle = null
  }
  eyeCareEndAtMs = null
}

function startEyeCare() {
  stopEyeCare()
  eyeCareDismissed.value = false
  eyeCareRemaining.value = 20
  eyeCareEndAtMs = Date.now() + 20_000
  eyeCareHandle = setInterval(() => {
    if (eyeCareEndAtMs === null) return
    const left = Math.max(0, Math.ceil((eyeCareEndAtMs - Date.now()) / 1000))
    eyeCareRemaining.value = left
    if (left <= 0) {
      stopEyeCare()
    }
  }, 250)
}

/** 按绝对截止时间反算剩余秒数，彻底免疫浏览器最小化/后台切页导致的定时器冻结与漂移 */
function remainingOf(deadlineMs: number): number {
  return Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000))
}

function persistClock() {
  if (phase.value !== 'running' && phase.value !== 'paused') {
    clearPersistedClock()
    return
  }
  const payload: PersistedFocusClock = {
    taskId: task.value?.id ?? null,
    mode: selectedPreset.value.mode,
    totalSeconds: totalSeconds.value,
    remainingSeconds: remainingSeconds.value,
    endAtMs,
    phase: phase.value,
    savedAt: Date.now(),
  }
  try {
    uni.setStorageSync(FOCUS_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // 静默兜底
  }
}

function clearPersistedClock() {
  try {
    uni.removeStorageSync(FOCUS_STORAGE_KEY)
  } catch {
    // 静默兜底
  }
}

function restorePersistedClock() {
  try {
    const raw = uni.getStorageSync(FOCUS_STORAGE_KEY)
    if (!raw || typeof raw !== 'string') return
    const saved = JSON.parse(raw) as Partial<PersistedFocusClock>
    if (
      !saved ||
      typeof saved.savedAt !== 'number' ||
      Date.now() - saved.savedAt > MAX_RESTORE_AGE_MS
    ) {
      clearPersistedClock()
      return
    }
    const currentTaskId = task.value?.id ?? null
    if (saved.taskId !== currentTaskId) return

    const matchedPreset = presets.find((p) => p.mode === saved.mode) ?? presets[0]
    selectedPreset.value = matchedPreset
    totalSeconds.value =
      typeof saved.totalSeconds === 'number' && saved.totalSeconds > 0
        ? saved.totalSeconds
        : matchedPreset.minutes * 60

    if (saved.phase === 'running' && typeof saved.endAtMs === 'number') {
      endAtMs = saved.endAtMs
      phase.value = 'running'
      startTicking()
    } else if (saved.phase === 'paused' && typeof saved.remainingSeconds === 'number') {
      endAtMs = null
      remainingSeconds.value = Math.max(0, Math.min(totalSeconds.value, saved.remainingSeconds))
      phase.value = 'paused'
    }
  } catch {
    clearPersistedClock()
  }
}

function handleVisibilityChange() {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
  syncRemaining()
}

function handleWindowFocus() {
  syncRemaining()
}

onMounted(() => {
  try {
    const info = uni.getSystemInfoSync()
    statusBarHeight.value = Math.max(16, info.statusBarHeight || 16)
  } catch {
    statusBarHeight.value = 16
  }

  restorePersistedClock()

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleWindowFocus)
  }
})

onShow(() => {
  syncRemaining()
})

onUnmounted(() => {
  clearTimer()
  stopEyeCare()
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('focus', handleWindowFocus)
  }
})

const modeLabel = computed(() => selectedPreset.value.label)

const formattedTime = computed(() => {
  const m = Math.floor(remainingSeconds.value / 60)
  const s = remainingSeconds.value % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
})

const progressDeg = computed(() => {
  if (totalSeconds.value <= 0) return 0
  const done = totalSeconds.value - remainingSeconds.value
  return Math.round((done / totalSeconds.value) * 360)
})

const ringStyle = computed(() => ({
  background: `conic-gradient(var(--brand) ${progressDeg.value}deg, var(--bg-subtle) ${progressDeg.value}deg)`,
}))

function clearTimer() {
  if (timerHandle !== null) {
    clearInterval(timerHandle)
    timerHandle = null
  }
}

function syncRemaining() {
  if (phase.value !== 'running' || endAtMs === null) return
  const next = remainingOf(endAtMs)
  if (next <= 0) {
    remainingSeconds.value = 0
    endAtMs = null
    clearTimer()
    phase.value = 'done'
    clearPersistedClock()
    startEyeCare()
    void logSession(totalSeconds.value, true)
    return
  }
  remainingSeconds.value = next
}

function startTicking() {
  clearTimer()
  syncRemaining()
  if (phase.value !== 'running') return
  timerHandle = setInterval(() => {
    syncRemaining()
  }, 250)
}

function selectPreset(p: Preset) {
  selectedPreset.value = p
  dialMinutes.value = p.minutes
  totalSeconds.value = p.minutes * 60
  remainingSeconds.value = p.minutes * 60
}

function setCustomMinutes(minutes: number) {
  const clean = Math.max(2, Math.min(90, Math.round(minutes)))
  dialMinutes.value = clean
  totalSeconds.value = clean * 60
  remainingSeconds.value = clean * 60
  if (clean <= 5) selectedPreset.value = presets[0]
  else if (clean >= 40) selectedPreset.value = presets[2]
  else selectedPreset.value = presets[1]
}

function startTimer() {
  stopEyeCare()
  sessionLogged = false
  remainingSeconds.value = totalSeconds.value
  endAtMs = Date.now() + totalSeconds.value * 1000
  phase.value = 'running'
  persistClock()
  startTicking()
}

function pauseTimer() {
  syncRemaining()
  if (phase.value !== 'running') return
  clearTimer()
  endAtMs = null
  phase.value = 'paused'
  persistClock()
}

function resumeTimer() {
  if (remainingSeconds.value <= 0) {
    phase.value = 'done'
    clearPersistedClock()
    startEyeCare()
    void logSession(totalSeconds.value, true)
    return
  }
  endAtMs = Date.now() + remainingSeconds.value * 1000
  phase.value = 'running'
  persistClock()
  startTicking()
}

function startNextFocus() {
  selectPreset(presets[1])
  startTimer()
}

async function logSession(actualSeconds: number, completed: boolean) {
  if (sessionLogged || actualSeconds < 30) return
  sessionLogged = true
  try {
    await luminaApi.recordFocusSession({
      taskId: task.value?.id ?? null,
      mode: selectedPreset.value.mode,
      plannedSeconds: totalSeconds.value,
      actualSeconds,
      completed,
    })
  } catch {
    // silent fallback
  }
}

async function completeTask() {
  if (finishing.value) return
  syncRemaining()
  finishing.value = true
  clearTimer()
  endAtMs = null
  clearPersistedClock()
  const elapsed = Math.max(0, totalSeconds.value - remainingSeconds.value)
  if (elapsed >= 30) {
    await logSession(elapsed, true)
  }
  try {
    if (task.value) {
      await luminaApi.taskAction(task.value.id, 'complete')
    }
    uni.showToast({ title: '太棒了，任务已完成', icon: 'none' })
    goBack()
  } catch (err) {
    uni.showToast({ title: err instanceof Error ? err.message : '操作失败', icon: 'none' })
  } finally {
    finishing.value = false
  }
}

function goBack() {
  clearTimer()
  endAtMs = null
  clearPersistedClock()
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
  } else {
    uni.reLaunch({ url: '/pages/today/index' })
  }
}
</script>

<style scoped lang="scss">
.focus-shell {
  min-height: 100vh;
  background: var(--bg-canvas);
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
}

/* #ifdef H5 */
@media (min-width: 540px) {
  .focus-shell {
    max-width: var(--mobile-frame-width);
    margin: 0 auto;
    border-left: 1px solid var(--border-hair);
    border-right: 1px solid var(--border-hair);
    box-shadow: var(--shadow-frame);
  }
}
/* #endif */

.focus-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
}

.back-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.focus-q {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--brand);
}

.focus-body {
  flex: 1;
  padding: 18px 20px calc(28px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}

.focus-title {
  font-size: 21px;
  text-align: center;
  color: var(--text-primary);
  line-height: 1.38;
}

.focus-step {
  padding: 6px 12px;
  border-left: 2px solid var(--border-strong);
  font-size: 13px;
  color: var(--text-secondary);
  text-align: left;
  max-width: 100%;
}

.ring-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 8px 0;
}

.ring-outer {
  width: 248px;
  height: 248px;
  border-radius: 999px;
  padding: 12px;
  box-shadow: var(--shadow-card);
  display: flex;
  align-items: center;
  justify-content: center;
}

.ring-inner {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: var(--bg-card);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 16px;
}

.ring-mode {
  font-size: 12px;
  font-weight: 700;
  color: var(--brand);
}

.ring-time {
  font-size: 48px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--text-primary);
  line-height: 1.1;
}

.ring-sub {
  font-size: 12px;
  color: var(--text-muted);
  text-align: center;
}

.preset-row {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.preset-chip {
  padding: 10px 8px;
  border-radius: var(--radius-md);
  background: var(--bg-card);
  border: 1.5px solid var(--border-hair);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  cursor: pointer;
}

.preset-chip.is-on {
  border-color: var(--brand);
  background: var(--brand-soft);
}

.preset-chip__min {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-primary);
}

.preset-chip__tag {
  font-size: 11px;
  color: var(--text-muted);
}

.focus-actions {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.big-btn {
  width: 100%;
  min-height: 48px;
  font-size: 15px;
}

.eyecare-card {
  width: 100%;
  padding: 12px 14px;
  border-radius: var(--radius-card);
  background: var(--success-soft);
  border: 1px solid var(--success-border);
  border-left: 2.5px solid var(--success);
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-bottom: 12px;
}

.eyecare-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.eyecare-card__title {
  font-size: 13px;
  font-weight: 700;
  color: var(--success);
}

.eyecare-card__skip {
  font-size: 12px;
  color: var(--text-muted);
  cursor: pointer;
}

.eyecare-card__text {
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--text-secondary);
}

.eyecare-card__track {
  height: 4px;
  border-radius: 999px;
  background: var(--bg-subtle);
  overflow: hidden;
}

.eyecare-card__fill {
  height: 100%;
  border-radius: 999px;
  background: var(--success);
  transition: width 220ms linear;
}
</style>
