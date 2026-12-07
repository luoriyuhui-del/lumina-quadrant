<template>
  <view
    class="sf-root"
    :class="{ 'is-open': isOpen, 'is-calm': calm }"
    @touchstart="onTouchStart"
    @touchmove="onTouchMove"
    @touchend="onTouchEnd"
    @touchcancel="onTouchEnd"
    @mousedown="onMouseDown"
  >
    <!-- 1. 下拉过程中的顶部揭幕预览区（严格裁剪在拉开的缝隙内，绝不覆盖一楼文字） -->
    <view class="sf-peek" :style="peekStyle">
      <view class="sf-peek__inner" :style="peekInnerStyle">
        <view class="sf-peek__brand">
          <wd-icon name="star-on" size="13px" color="var(--ai-accent)" />
          <text class="sf-peek__title">Lumina 二楼 · 专注静室</text>
        </view>
        <view
          class="sf-indicator__pill"
          :class="{
            'is-refresh': stage === 'refresh',
            'is-second': stage === 'second',
          }"
        >
          <view class="sf-indicator__dot" />
          <text class="sf-indicator__text">{{ stageText }}</text>
        </view>
        <view class="sf-peek__bar">
          <view
            class="sf-peek__fill"
            :style="{ width: `${Math.round(progressToSecond * 100)}%` }"
          />
        </view>
      </view>
    </view>

    <!-- 2. 一楼正常页面主舞台（不透明画布实体，下拉时整页平滑下移揭开顶部幕布） -->
    <view
      class="sf-first-floor"
      :class="{ 'is-pulled': pullOffset > 4 }"
      :style="firstFloorStyle"
    >
      <slot />
    </view>

    <!-- 3. 完全进入后的全屏沉浸二楼静室（实色不透明，高于 TabBar 400、低于弹窗 900） -->
    <view
      class="sf-second-floor"
      :class="{ 'is-open': isOpen }"
      :style="secondFloorStyle"
    >
      <view class="sf-sanctuary">
        <view class="sf-sanctuary__head">
          <view class="sf-sanctuary__badge">
            <wd-icon name="star-on" size="13px" color="var(--ai-accent)" />
            <text>Lumina 二楼 · 专注静室</text>
          </view>
          <view class="sf-close-btn tap-scale" @tap="closeFloor">
            <text>返回一楼</text>
            <wd-icon name="arrow-up" size="13px" color="var(--text-secondary)" />
          </view>
        </view>

        <slot name="second-floor" :close="closeFloor" />

        <view class="sf-return-bar" @tap="closeFloor">
          <view class="sf-return-bar__pill" />
          <text class="sf-return-bar__text">轻点或上滑返回今日列表</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import {
  clamp,
  projectVelocity,
  rubberBand,
  triggerHaptic,
  VelocityTracker,
} from '@/utils/physics'

const props = withDefaults(
  defineProps<{
    calm?: boolean
    scrollTop?: number
  }>(),
  {
    calm: false,
    scrollTop: 0,
  },
)

const emit = defineEmits<{
  refresh: []
  openChange: [open: boolean]
}>()

const REFRESH_THRESHOLD = 56
const SECOND_FLOOR_THRESHOLD = 114

const pullOffset = ref(0)
const isDragging = ref(false)
const isOpen = ref(false)
const isRefreshing = ref(false)
const hapticFired = ref<'none' | 'refresh' | 'second'>('none')

const tracker = new VelocityTracker()
let startX = 0
let startY = 0
let dragActive = false
let lockedHorizontal = false
let mouseTracking = false

const stage = computed<'idle' | 'pull' | 'refresh' | 'second'>(() => {
  if (isRefreshing.value) return 'refresh'
  if (pullOffset.value >= SECOND_FLOOR_THRESHOLD) return 'second'
  if (pullOffset.value >= REFRESH_THRESHOLD) return 'refresh'
  if (pullOffset.value > 6) return 'pull'
  return 'idle'
})

const stageText = computed(() => {
  if (isRefreshing.value) return '正在同步今日任务…'
  if (stage.value === 'second') return '松手进入 · 灵感二楼'
  if (stage.value === 'refresh') return '继续下拉进二楼 · 松手刷新'
  return '下拉刷新 · 继续拉进二楼'
})

const progressToSecond = computed(() =>
  clamp(pullOffset.value / SECOND_FLOOR_THRESHOLD, 0, 1),
)

const peekStyle = computed(() => {
  const h = isOpen.value ? 0 : pullOffset.value
  return {
    height: `${h.toFixed(1)}px`,
    opacity: h > 4 ? '1' : '0',
    transition: isDragging.value
      ? 'none'
      : 'height 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
  }
})

const peekInnerStyle = computed(() => {
  const p = progressToSecond.value
  const scale = props.calm ? 1 : 0.92 + 0.08 * p
  return {
    opacity: clamp((pullOffset.value - 12) / 56, 0, 1).toFixed(3),
    transform: `scale(${scale.toFixed(3)})`,
  }
})

const firstFloorStyle = computed(() => {
  const transition = isDragging.value
    ? 'none'
    : 'transform 400ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 280ms ease'
  if (isOpen.value) {
    return {
      transform: 'translate3d(0, 100vh, 0)',
      transition,
      pointerEvents: 'none' as const,
    }
  }
  return {
    transform:
      pullOffset.value > 0
        ? `translate3d(0, ${pullOffset.value.toFixed(1)}px, 0)`
        : 'translate3d(0, 0, 0)',
    transition,
  }
})

const secondFloorStyle = computed(() => ({
  transform: isOpen.value
    ? 'translate3d(0, 0, 0)'
    : 'translate3d(0, -100%, 0)',
  opacity: isOpen.value ? '1' : '0',
  visibility: isOpen.value ? ('visible' as const) : ('hidden' as const),
  transition: props.calm
    ? 'opacity 180ms ease, visibility 180ms ease'
    : 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease, visibility 300ms ease',
}))

function getCurrentScrollTop(): number {
  /* #ifdef H5 */
  if (typeof window !== 'undefined') {
    return Math.max(
      props.scrollTop,
      window.scrollY || document.documentElement?.scrollTop || 0,
    )
  }
  /* #endif */
  return props.scrollTop
}

function beginDrag(clientX: number, clientY: number) {
  if (isRefreshing.value) return
  if (!isOpen.value && getCurrentScrollTop() > 4) return
  startX = clientX
  startY = clientY
  dragActive = true
  lockedHorizontal = false
  hapticFired.value = 'none'
  tracker.reset(clientX, clientY)
}

function moveDrag(clientX: number, clientY: number, prevent?: () => void) {
  if (!dragActive) return
  const dx = clientX - startX
  const dy = clientY - startY

  if (!isDragging.value) {
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      lockedHorizontal = true
      dragActive = false
      return
    }
    if (!isOpen.value && dy <= 6) return
    if (isOpen.value && dy >= -6) return
  }
  if (lockedHorizontal) return

  // 二楼展开时支持向上滑返回一楼
  if (isOpen.value) {
    if (dy < -52) {
      dragActive = false
      closeFloor()
    }
    return
  }

  // 一楼顶部向下橡皮筋阻尼拉扯（仅揭露顶部缝隙，一楼整页实体平滑下移）
  if (dy > 0) {
    isDragging.value = true
    prevent?.()
    tracker.push(clientX, clientY)
    const damped = rubberBand(dy, 290, 0.58)
    pullOffset.value = damped

    if (damped >= SECOND_FLOOR_THRESHOLD && hapticFired.value !== 'second') {
      hapticFired.value = 'second'
      triggerHaptic('medium')
    } else if (
      damped >= REFRESH_THRESHOLD &&
      damped < SECOND_FLOOR_THRESHOLD &&
      hapticFired.value === 'none'
    ) {
      hapticFired.value = 'refresh'
      triggerHaptic('light')
    }
  }
}

function endDrag() {
  if (!dragActive && !isDragging.value) return
  dragActive = false
  const wasDragging = isDragging.value
  isDragging.value = false
  if (!wasDragging) return

  const { vy } = tracker.velocity()
  const projected = projectVelocity(pullOffset.value, Math.max(0, vy))

  if (
    pullOffset.value >= SECOND_FLOOR_THRESHOLD ||
    projected >= SECOND_FLOOR_THRESHOLD + 24
  ) {
    openFloor()
    return
  }

  if (pullOffset.value >= REFRESH_THRESHOLD) {
    isRefreshing.value = true
    pullOffset.value = 60
    emit('refresh')
    setTimeout(() => {
      isRefreshing.value = false
      pullOffset.value = 0
    }, 680)
    return
  }

  pullOffset.value = 0
}

function openFloor() {
  pullOffset.value = 0
  isOpen.value = true
  triggerHaptic('medium')
  emit('openChange', true)
}

function closeFloor() {
  isOpen.value = false
  pullOffset.value = 0
  emit('openChange', false)
}

function onTouchStart(e: TouchEvent) {
  const t = e.touches?.[0]
  if (!t) return
  beginDrag(t.clientX, t.clientY)
}

function onTouchMove(e: TouchEvent) {
  const t = e.touches?.[0]
  if (!t) return
  moveDrag(t.clientX, t.clientY, () => {
    if (e.cancelable) e.preventDefault()
  })
}

function onTouchEnd() {
  endDrag()
}

/* #ifdef H5 */
function onWindowMouseMove(e: MouseEvent) {
  if (!mouseTracking) return
  moveDrag(e.clientX, e.clientY)
}

function onWindowMouseUp() {
  if (!mouseTracking) return
  mouseTracking = false
  endDrag()
  window.removeEventListener('mousemove', onWindowMouseMove)
  window.removeEventListener('mouseup', onWindowMouseUp)
}
/* #endif */

function onMouseDown(e: MouseEvent) {
  /* #ifdef H5 */
  if (e.button !== 0) return
  const target = e.target as HTMLElement | null
  if (target?.closest('button, input, textarea, a, .fan-deck, .mp-hstrip')) return
  mouseTracking = true
  beginDrag(e.clientX, e.clientY)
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

defineExpose({ openFloor, closeFloor, isOpen })
</script>

<style scoped lang="scss">
.sf-root {
  position: relative;
  min-height: 100vh;
  overflow-x: hidden;
  background: var(--bg-canvas);
}

/* 顶部揭幕区：严格限制在 pullOffset 高度内 overflow:hidden，绝不与一楼叠字 */
.sf-peek {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 12;
  overflow: hidden;
  pointer-events: none;
  background: linear-gradient(180deg, var(--ai-surface) 0%, var(--bg-canvas) 100%);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

/* #ifdef H5 */
@media (min-width: 540px) {
  .sf-peek,
  .sf-second-floor {
    max-width: var(--mobile-frame-width);
    margin: 0 auto;
  }
}
/* #endif */

.sf-peek__inner {
  width: 100%;
  max-width: var(--mobile-frame-width);
  padding: 12px 18px 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.sf-peek__brand {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.sf-peek__title {
  font-size: 12px;
  font-weight: 700;
  color: var(--ai-accent);
  letter-spacing: 0.02em;
}

.sf-peek__bar {
  width: 96px;
  height: 3px;
  border-radius: 999px;
  background: var(--border-hair);
  overflow: hidden;
}

.sf-peek__fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--brand) 0%, var(--ai-accent) 100%);
}

/* 一楼实体幕布：不透明画布，高于揭幕区 */
.sf-first-floor {
  position: relative;
  z-index: 20;
  min-height: 100vh;
  background: var(--bg-canvas);
  will-change: transform;
}

.sf-first-floor.is-pulled {
  border-radius: 22px 22px 0 0;
  box-shadow: 0 -10px 28px rgba(15, 23, 42, 0.08);
  overflow: hidden;
}

/* 全屏二楼静室：实色不透明，未展开时完全收在顶部视口外 */
.sf-second-floor {
  position: fixed;
  inset: 0;
  z-index: 600;
  pointer-events: none;
  background-color: var(--bg-canvas);
  background-image: radial-gradient(
    ellipse 95% 42% at 50% -6%,
    var(--ai-surface) 0%,
    transparent 74%
  );
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}

.sf-second-floor.is-open {
  pointer-events: auto;
}

.sf-sanctuary {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: calc(env(safe-area-inset-top) + 20px) 18px
    calc(env(safe-area-inset-bottom) + 22px);
  max-width: var(--mobile-frame-width);
  width: 100%;
  margin: 0 auto;
}

.sf-sanctuary__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.sf-sanctuary__badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--ai-border);
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ai-accent);
}

.sf-close-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-secondary);
  cursor: pointer;
}

.sf-return-bar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding-top: 12px;
  cursor: pointer;
}

.sf-return-bar__pill {
  width: 40px;
  height: 4px;
  border-radius: 999px;
  background: var(--border-strong);
}

.sf-return-bar__text {
  font-size: 12px;
  color: var(--text-muted);
}

.sf-indicator__pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 13px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06);
  transition: background 180ms ease, border-color 180ms ease, transform 180ms ease;
}

.sf-indicator__pill.is-second {
  background: var(--ai-surface);
  border-color: var(--ai-border);
  transform: scale(1.04);
}

.sf-indicator__dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--brand);
}

.sf-indicator__pill.is-second .sf-indicator__dot {
  background: var(--ai-accent);
}

.sf-indicator__text {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}

.sf-indicator__pill.is-second .sf-indicator__text {
  color: var(--ai-accent);
}
</style>
