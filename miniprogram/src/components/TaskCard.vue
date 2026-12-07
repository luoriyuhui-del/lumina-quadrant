<template>
  <view class="task-swipe-wrap">
    <!-- 底层清透 Bento 快捷动作槽（一段三按钮 / 二段重滑直接完成） -->
    <view
      v-if="!isClosed"
      class="swipe-tray"
      :class="{ 'is-heavy': heavyArmed }"
      :style="trayStyle"
    >
      <view v-if="heavyArmed" class="swipe-heavy-banner">
        <wd-icon name="check" size="18px" color="#ffffff" />
        <text class="swipe-heavy-banner__text">松手直接完成</text>
      </view>
      <view v-else class="swipe-actions">
        <view
          class="swipe-btn swipe-btn--quad tap-scale"
          :style="btnRevealStyle(0)"
          @tap="openMove"
        >
          <wd-icon name="view-module" size="16px" color="var(--q2)" />
          <text class="swipe-btn__label">换象限</text>
        </view>
        <view
          class="swipe-btn swipe-btn--postpone tap-scale"
          :style="btnRevealStyle(1)"
          @tap="handleSwipeAction('postpone')"
        >
          <wd-icon name="time" size="16px" color="var(--q3)" />
          <text class="swipe-btn__label">顺延</text>
        </view>
        <view
          class="swipe-btn swipe-btn--done tap-scale"
          :style="btnRevealStyle(2)"
          @tap="handleSwipeAction('complete')"
        >
          <wd-icon name="check" size="16px" color="var(--success)" />
          <text class="swipe-btn__label">完成</text>
        </view>
      </view>
    </view>

    <!-- 顶层可左滑任务卡 -->
    <view
      class="task-card bento-card"
      :class="[
        `task-card--${task.quadrant}`,
        { 'is-closed': isClosed, 'is-swiping': dragging },
      ]"
      :style="cardTranslateStyle"
      @touchstart="onTouchStart"
      @touchmove="onTouchMove"
      @touchend="onTouchEnd"
      @touchcancel="onTouchEnd"
      @mousedown="onMouseDown"
      @tap="onCardTap"
    >
      <view class="task-card__main">
        <view
          class="check-circle tap-scale"
          :class="{ 'is-done': task.status === 'COMPLETED' }"
          role="button"
          :aria-label="isClosed ? `重新打开 ${task.title}` : `完成 ${task.title}`"
          @tap.stop="toggleComplete"
        >
          <wd-icon
            v-if="task.status === 'COMPLETED'"
            name="check"
            size="13px"
            color="#ffffff"
          />
        </view>

        <view class="task-card__body">
          <view class="task-card__top">
            <text class="task-card__title">{{ task.title }}</text>
            <view
              v-if="!isClosed"
              class="focus-chip tap-scale"
              @tap.stop="$emit('focus', task)"
            >
              <wd-icon name="clock" size="12px" color="var(--brand)" />
              <text>专注</text>
            </view>
            <view
              v-else
              class="reopen-chip tap-scale"
              @tap.stop="runAction('reopen')"
            >
              <text>恢复</text>
            </view>
          </view>

          <view v-if="task.firstStep" class="first-step-pill">
            <text class="first-step-pill__arrow">▸</text>
            <text class="first-step-pill__text">{{ task.firstStep }}</text>
          </view>

          <view class="task-card__meta">
            <text class="q-badge" :class="`q-badge--${task.quadrant}`">
              {{ task.quadrant }}
            </text>
            <text class="meta-item">{{ formatCnDate(task.plannedDate) }}</text>
            <text v-if="task.estimateMinutes" class="meta-item num">
              {{ task.estimateMinutes }}m
            </text>
            <text v-if="task.subtasks.length > 0" class="meta-item num">
              子任务 {{ doneSubtasks }}/{{ task.subtasks.length }}
            </text>
            <text v-if="(task.postponeCount ?? 0) > 0" class="meta-item meta-warn num">
              顺延 {{ task.postponeCount }} 次
            </text>
          </view>

          <view
            v-if="isStuck"
            class="stuck-pill tap-scale"
            @tap.stop="$emit('unstuck', task)"
          >
            <wd-icon name="tips" size="13px" color="var(--q3)" />
            <text class="stuck-pill__text">
              {{ stuckLabel }} · AI 帮我拆一步
            </text>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { luminaApi } from '@/api/lumina'
import type { Task } from '@/api/types'
import { useUiStore } from '@/stores/ui'
import { formatCnDate, stuckDaysOf } from '@/utils/dates'
import { clamp, rubberBand, triggerHaptic } from '@/utils/physics'

const props = defineProps<{
  task: Task
}>()

const emit = defineEmits<{
  changed: []
  focus: [task: Task]
  unstuck: [task: Task]
  move: [task: Task]
}>()

const ui = useUiStore()
const busy = ref(false)
const OPEN_WIDTH = 194
const HEAVY_THRESHOLD = 232

const offsetX = ref(0)
const dragging = ref(false)
const heavyArmed = ref(false)

let startX = 0
let startY = 0
let baseOffset = 0
let lockMode: 'none' | 'horizontal' | 'vertical' = 'none'
let mouseActive = false
let suppressNextTap = false

const isClosed = computed(
  () => props.task.status === 'COMPLETED' || props.task.status === 'CANCELLED',
)
const doneSubtasks = computed(
  () => props.task.subtasks.filter((item) => item.done).length,
)
const days = computed(() =>
  props.task.status === 'TODO' ? stuckDaysOf(props.task.createdAt) : 0,
)
const postpones = computed(() => props.task.postponeCount ?? 0)
const isStuck = computed(
  () => props.task.status === 'TODO' && (days.value >= 3 || postpones.value >= 2),
)
const stuckLabel = computed(() => {
  if (days.value >= 3 && postpones.value >= 2) {
    return `躺了 ${days.value} 天 · 顺延 ${postpones.value} 次`
  }
  if (postpones.value >= 2) return `已顺延 ${postpones.value} 次`
  return `已停留 ${days.value} 天`
})

const revealProgress = computed(() =>
  clamp(-offsetX.value / OPEN_WIDTH, 0, 1),
)

const cardTranslateStyle = computed(() => ({
  transform: `translate3d(${offsetX.value.toFixed(1)}px, 0, 0)`,
  transition: dragging.value
    ? 'none'
    : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
}))

const trayStyle = computed(() => ({
  opacity: revealProgress.value > 0.02 ? '1' : '0',
  pointerEvents: offsetX.value <= -30 ? ('auto' as const) : ('none' as const),
}))

function btnRevealStyle(slotIndex: number) {
  const p = clamp((revealProgress.value - slotIndex * 0.08) / 0.84, 0, 1)
  const scale = ui.calmMode ? 1 : 0.82 + 0.18 * p
  return {
    transform: `scale(${scale.toFixed(3)})`,
    opacity: (0.45 + 0.55 * p).toFixed(2),
  }
}

function beginSwipe(x: number, y: number) {
  if (isClosed.value || busy.value) return
  startX = x
  startY = y
  baseOffset = offsetX.value
  lockMode = 'none'
  suppressNextTap = false
}

function moveSwipe(x: number, y: number, prevent?: () => void) {
  if (isClosed.value || busy.value) return
  const dx = x - startX
  const dy = y - startY

  if (lockMode === 'none') {
    if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return
    if (Math.abs(dy) > Math.abs(dx) * 1.15) {
      lockMode = 'vertical'
      return
    }
    lockMode = 'horizontal'
    dragging.value = true
    suppressNextTap = true
  }
  if (lockMode !== 'horizontal') return

  prevent?.()
  const raw = baseOffset + dx
  if (raw >= 0) {
    offsetX.value = 0
    heavyArmed.value = false
    return
  }

  const dist = -raw
  if (dist <= OPEN_WIDTH) {
    offsetX.value = -dist
    heavyArmed.value = false
  } else {
    // 超过一段宽度后进入 iOS 橡皮筋阻尼区间，支持二段重滑触发直接完成
    const extra = rubberBand(dist - OPEN_WIDTH, 180, 0.72)
    const total = OPEN_WIDTH + extra
    offsetX.value = -total
    const shouldArm = !ui.calmMode && total >= HEAVY_THRESHOLD
    if (shouldArm !== heavyArmed.value) {
      heavyArmed.value = shouldArm
      if (shouldArm) triggerHaptic('medium')
    }
  }
}

function endSwipe() {
  if (!dragging.value) {
    lockMode = 'none'
    return
  }
  dragging.value = false
  lockMode = 'none'

  if (heavyArmed.value) {
    heavyArmed.value = false
    offsetX.value = 0
    void runAction('complete')
    return
  }

  if (-offsetX.value >= OPEN_WIDTH * 0.42) {
    offsetX.value = -OPEN_WIDTH
  } else {
    offsetX.value = 0
  }
}

function onCardTap() {
  if (suppressNextTap) {
    suppressNextTap = false
    return
  }
  if (offsetX.value !== 0) {
    offsetX.value = 0
  }
}

function onTouchStart(e: TouchEvent) {
  const t = e.touches?.[0]
  if (!t) return
  beginSwipe(t.clientX, t.clientY)
}

function onTouchMove(e: TouchEvent) {
  const t = e.touches?.[0]
  if (!t) return
  moveSwipe(t.clientX, t.clientY, () => {
    if (e.cancelable) e.preventDefault()
  })
}

function onTouchEnd() {
  endSwipe()
}

/* #ifdef H5 */
function onWindowMouseMove(e: MouseEvent) {
  if (!mouseActive) return
  moveSwipe(e.clientX, e.clientY)
}

function onWindowMouseUp() {
  if (!mouseActive) return
  mouseActive = false
  endSwipe()
  window.removeEventListener('mousemove', onWindowMouseMove)
  window.removeEventListener('mouseup', onWindowMouseUp)
}
/* #endif */

function onMouseDown(e: MouseEvent) {
  /* #ifdef H5 */
  if (e.button !== 0 || isClosed.value) return
  const target = e.target as HTMLElement | null
  if (target?.closest('.check-circle, .focus-chip, .reopen-chip, .stuck-pill')) {
    return
  }
  mouseActive = true
  beginSwipe(e.clientX, e.clientY)
  window.addEventListener('mousemove', onWindowMouseMove)
  window.addEventListener('mouseup', onWindowMouseUp)
  /* #endif */
}

onBeforeUnmount(() => {
  /* #ifdef H5 */
  window.removeEventListener('mousemove', onWindowMouseMove)
  window.removeEventListener('mouseup', onWindowMouseUp)
  /* #endif */
})

async function runAction(action: 'complete' | 'postpone' | 'reopen') {
  if (busy.value) return
  busy.value = true
  try {
    await luminaApi.taskAction(props.task.id, action)
    uni.showToast({
      title: action === 'complete' ? '已完成' : action === 'postpone' ? '已顺延到明天' : '已恢复待办',
      icon: 'none',
    })
    emit('changed')
  } catch (err) {
    uni.showToast({
      title: err instanceof Error ? err.message : '操作失败',
      icon: 'none',
    })
  } finally {
    busy.value = false
  }
}

function toggleComplete() {
  offsetX.value = 0
  if (isClosed.value) {
    void runAction('reopen')
  } else {
    void runAction('complete')
  }
}

function handleSwipeAction(action: 'complete' | 'postpone') {
  offsetX.value = 0
  void runAction(action)
}

function openMove() {
  offsetX.value = 0
  emit('move', props.task)
}
</script>

<style scoped lang="scss">
.task-swipe-wrap {
  position: relative;
  margin-bottom: 10px;
  border-radius: var(--radius-card);
  overflow: hidden;
  background: var(--bg-canvas);
}

.task-card {
  position: relative;
  z-index: 2;
  padding: 13px 14px;
  border-left: 3px solid transparent;
  will-change: transform;
  touch-action: pan-y;
}

.task-card.is-swiping {
  user-select: none;
}

.swipe-tray {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  align-items: stretch;
  justify-content: flex-end;
  padding: 2px 2px 2px 10px;
  background: var(--bg-canvas);
  transition: background-color 180ms ease;
}

.swipe-tray.is-heavy {
  background: var(--success-soft);
}

.swipe-heavy-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 196px;
  padding: 0 18px;
  border-radius: var(--radius-md);
  background: var(--success);
  color: #ffffff;
  font-size: 13.5px;
  font-weight: 700;
  box-shadow: 0 8px 20px rgba(16, 185, 129, 0.28);
  animation: swipe-pop 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes swipe-pop {
  from {
    transform: scale(0.92);
  }
  to {
    transform: scale(1);
  }
}

.swipe-heavy-banner__text {
  line-height: 1;
}

.task-card--Q1 {
  border-left-color: var(--q1);
}
.task-card--Q2 {
  border-left-color: var(--q2);
}
.task-card--Q3 {
  border-left-color: var(--q3);
}
.task-card--Q4 {
  border-left-color: var(--q4);
}

.task-card.is-closed {
  opacity: 0.62;
}

.task-card__main {
  display: flex;
  align-items: flex-start;
  gap: 11px;
}

.check-circle {
  width: 24px;
  height: 24px;
  margin-top: 1px;
  border-radius: 999px;
  border: 2px solid var(--border-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
}

.check-circle.is-done {
  background: var(--success);
  border-color: var(--success);
}

.task-card__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.task-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.task-card__title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.4;
  word-break: break-word;
}

.task-card.is-closed .task-card__title {
  text-decoration: line-through;
  color: var(--text-muted);
}

.focus-chip,
.reopen-chip {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.reopen-chip {
  background: var(--bg-subtle);
  color: var(--text-secondary);
}

.first-step-pill {
  display: flex;
  align-items: baseline;
  gap: 5px;
  padding: 6px 9px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  font-size: 12.5px;
  color: var(--text-secondary);
  line-height: 1.45;
}

.first-step-pill__arrow {
  color: var(--brand);
  font-size: 11px;
}

.task-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.q-badge {
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
}

.q-badge--Q1 {
  background: var(--q1-bg);
  color: var(--q1);
}
.q-badge--Q2 {
  background: var(--q2-bg);
  color: var(--q2);
}
.q-badge--Q3 {
  background: var(--q3-bg);
  color: var(--q3);
}
.q-badge--Q4 {
  background: var(--q4-bg);
  color: var(--q4);
}

.meta-item {
  font-size: 12px;
  color: var(--text-muted);
}

.meta-warn {
  color: var(--q3);
  font-weight: 500;
}

.stuck-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: flex-start;
  padding: 5px 10px;
  border-radius: var(--radius-pill);
  background: var(--q3-bg);
  border: 1px solid var(--q3-border);
  cursor: pointer;
}

.stuck-pill__text {
  font-size: 12px;
  font-weight: 600;
  color: var(--q3);
}

.swipe-actions {
  display: flex;
  align-items: stretch;
  gap: 6px;
  height: 100%;
  padding: 2px 2px 2px 8px;
  background: var(--bg-canvas);
}

.swipe-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 58px;
  border-radius: var(--radius-md);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 160ms ease,
    opacity 160ms ease;
}

.swipe-btn:active {
  transform: scale(0.94);
}

.swipe-btn__label {
  line-height: 1.1;
}

.swipe-btn--quad {
  background: var(--q2-bg);
  color: var(--q2);
  border: 1px solid var(--q2-border);
}

.swipe-btn--postpone {
  background: var(--warning-soft);
  color: var(--q3);
  border: 1px solid var(--q3-border);
}

.swipe-btn--done {
  background: var(--success-soft);
  color: var(--success);
  border: 1px solid rgba(16, 185, 129, 0.28);
}
</style>
