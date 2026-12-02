<template>
  <view class="focus-shell" :class="{ 'theme-dark': ui.dark }">
    <view class="focus-top" :style="{ paddingTop: `${statusBarHeight}px` }">
      <view class="back-pill tap-scale" @tap="goBack">
        <wd-icon name="arrow-left" size="18px" color="var(--text-primary)" />
        <text>返回</text>
      </view>
      <text class="focus-q" v-if="task">{{ task.quadrant }} · 沉浸专注</text>
    </view>

    <view class="focus-body">
      <text class="focus-title">{{ task?.title || '专注计时' }}</text>
      <view v-if="task?.firstStep" class="focus-step">
        <text>▸ {{ task.firstStep }}</text>
      </view>

      <!-- 大圆环计时器 -->
      <view class="ring-wrap">
        <view class="ring-outer" :style="ringStyle">
          <view class="ring-inner">
            <text class="ring-mode">{{ modeLabel }}</text>
            <text class="ring-time num">{{ formattedTime }}</text>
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

      <!-- 底部大触控操作区 -->
      <view class="focus-actions">
        <button
          v-if="phase === 'idle'"
          class="pill-btn pill-btn--primary big-btn tap-scale"
          @tap="startTimer"
        >
          开始 {{ selectedPreset.minutes }} 分钟专注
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
import { luminaApi } from '@/api/lumina'
import { useTaskStore } from '@/stores/tasks'
import { useUiStore } from '@/stores/ui'

interface Preset {
  mode: 'warmup' | 'focus' | 'long'
  minutes: number
  label: string
}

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
const totalSeconds = ref(presets[0].minutes * 60)
const remainingSeconds = ref(presets[0].minutes * 60)
const phase = ref<'idle' | 'running' | 'paused' | 'done'>('idle')
const finishing = ref(false)
let timerHandle: ReturnType<typeof setInterval> | null = null
let sessionLogged = false

onMounted(() => {
  try {
    const info = uni.getSystemInfoSync()
    statusBarHeight.value = Math.max(16, info.statusBarHeight || 16)
  } catch {
    statusBarHeight.value = 16
  }
})

onUnmounted(() => {
  clearTimer()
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

function selectPreset(p: Preset) {
  selectedPreset.value = p
  totalSeconds.value = p.minutes * 60
  remainingSeconds.value = p.minutes * 60
}

function startTimer() {
  sessionLogged = false
  phase.value = 'running'
  clearTimer()
  timerHandle = setInterval(() => {
    if (remainingSeconds.value <= 1) {
      remainingSeconds.value = 0
      clearTimer()
      phase.value = 'done'
      void logSession(totalSeconds.value, true)
      return
    }
    remainingSeconds.value -= 1
  }, 1000)
}

function pauseTimer() {
  clearTimer()
  phase.value = 'paused'
}

function resumeTimer() {
  phase.value = 'running'
  clearTimer()
  timerHandle = setInterval(() => {
    if (remainingSeconds.value <= 1) {
      remainingSeconds.value = 0
      clearTimer()
      phase.value = 'done'
      void logSession(totalSeconds.value, true)
      return
    }
    remainingSeconds.value -= 1
  }, 1000)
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
  finishing.value = true
  clearTimer()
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
  font-size: 20px;
  font-weight: 800;
  text-align: center;
  color: var(--text-primary);
  line-height: 1.35;
}

.focus-step {
  padding: 8px 14px;
  border-radius: var(--radius-md);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  font-size: 13px;
  color: var(--text-secondary);
  text-align: center;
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
</style>
