<template>
  <view class="fan-deck" :class="{ 'is-calm': calm }">
    <view class="fan-deck__stage">
      <view
        v-for="entry in visibleLayers"
        :key="entry.key"
        class="fan-deck__card"
        :class="{
          'is-top': entry.depth === 0,
          'is-dragging': entry.depth === 0 && dragging,
          'is-flying': entry.depth === 0 && flyingDir !== null,
        }"
        :style="layerStyle(entry.depth)"
        @touchstart="entry.depth === 0 ? onTouchStart($event) : undefined"
        @touchmove="entry.depth === 0 ? onTouchMove($event) : undefined"
        @touchend="entry.depth === 0 ? onTouchEnd() : undefined"
        @touchcancel="entry.depth === 0 ? onTouchEnd() : undefined"
        @mousedown="entry.depth === 0 ? onMouseDown($event) : undefined"
      >
        <!-- 左右滑动意图柔和角标 -->
        <view
          v-if="entry.depth === 0 && leftHint && swipeIntent === 'left'"
          class="fan-badge fan-badge--left"
          :style="{ opacity: intentOpacity }"
        >
          <text>{{ leftHint }}</text>
        </view>
        <view
          v-if="entry.depth === 0 && rightHint && swipeIntent === 'right'"
          class="fan-badge fan-badge--right"
          :style="{ opacity: intentOpacity }"
        >
          <text>{{ rightHint }}</text>
        </view>

        <slot :item="entry.item" :index="entry.index" :is-top="entry.depth === 0" />
      </view>
    </view>

    <!-- 底部翻牌指引与无障碍切牌控键 -->
    <view v-if="items.length > 1" class="fan-deck__foot">
      <view class="fan-nav-btn tap-scale" @tap="triggerSwipe('left')">
        <wd-icon name="arrow-left" size="13px" color="var(--text-secondary)" />
        <text>{{ leftLabel }}</text>
      </view>
      <view class="fan-dots">
        <view
          v-for="idx in Math.min(items.length, 6)"
          :key="idx"
          class="fan-dot"
          :class="{ 'is-active': (idx - 1) === (activeIndex % Math.min(items.length, 6)) }"
        />
        <text class="fan-count num">{{ activeIndex + 1 }} / {{ items.length }}</text>
      </view>
      <view class="fan-nav-btn fan-nav-btn--right tap-scale" @tap="triggerSwipe('right')">
        <text>{{ rightLabel }}</text>
        <wd-icon name="arrow-right" size="13px" color="var(--brand)" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts" generic="T">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  clamp,
  computeFanLayer,
  projectVelocity,
  triggerHaptic,
  VelocityTracker,
} from '@/utils/physics'

const props = withDefaults(
  defineProps<{
    items: T[]
    keyField?: string
    leftLabel?: string
    rightLabel?: string
    leftHint?: string
    rightHint?: string
    calm?: boolean
  }>(),
  {
    keyField: 'id',
    leftLabel: '换一张',
    rightLabel: '确认',
    leftHint: '← 换一件',
    rightHint: '开始 →',
    calm: false,
  },
)

const emit = defineEmits<{
  swipeLeft: [item: T]
  swipeRight: [item: T]
  change: [item: T, index: number]
}>()

const activeIndex = ref(0)
const dragX = ref(0)
const dragY = ref(0)
const dragging = ref(false)
const flyingDir = ref<'left' | 'right' | null>(null)

const tracker = new VelocityTracker()
let startX = 0
let startY = 0
let gestureLocked: 'none' | 'horizontal' | 'vertical' = 'none'
let mouseActive = false
let flyTimer: ReturnType<typeof setTimeout> | null = null

watch(
  () => props.items.length,
  (len) => {
    if (len === 0) {
      activeIndex.value = 0
    } else if (activeIndex.value >= len) {
      activeIndex.value = 0
    }
  },
)

const visibleLayers = computed(() => {
  const len = props.items.length
  if (len === 0) return []
  const count = Math.min(3, len)
  const layers: { item: T; index: number; depth: number; key: string }[] = []
  for (let depth = count - 1; depth >= 0; depth--) {
    const idx = (activeIndex.value + depth) % len
    const item = props.items[idx]
    const rawKey =
      item && typeof item === 'object' && props.keyField in (item as object)
        ? String((item as Record<string, unknown>)[props.keyField])
        : String(idx)
    layers.push({ item, index: idx, depth, key: `${rawKey}-${depth}` })
  }
  return layers
})

const dragProgress = computed(() => {
  if (flyingDir.value) return 1
  return clamp(Math.abs(dragX.value) / 110, 0, 1)
})

const swipeIntent = computed<'left' | 'right' | null>(() => {
  if (dragX.value <= -24) return 'left'
  if (dragX.value >= 24) return 'right'
  return null
})

const intentOpacity = computed(() =>
  clamp((Math.abs(dragX.value) - 20) / 70, 0, 1).toFixed(2),
)

function layerStyle(depth: number) {
  if (depth === 0 && flyingDir.value) {
    const dir = flyingDir.value === 'right' ? 1 : -1
    return {
      transform: `translate3d(${dir * 380}px, -18px, 0) rotate(${dir * 16}deg)`,
      opacity: '0',
      zIndex: '30',
      transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
    }
  }
  const f = computeFanLayer(
    depth,
    depth === 0 ? dragX.value : 0,
    depth === 0 ? dragY.value : 0,
    dragProgress.value,
  )
  const rot = props.calm && depth > 0 ? 0 : f.rotateDeg
  const transition = dragging.value
    ? 'none'
    : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease'
  return {
    transform: `translate3d(${f.translateX.toFixed(1)}px, ${f.translateY.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${f.scale.toFixed(3)})`,
    opacity: f.opacity.toFixed(3),
    zIndex: String(f.zIndex),
    transition,
  }
}

function beginGesture(x: number, y: number) {
  if (flyingDir.value || props.items.length === 0) return
  startX = x
  startY = y
  gestureLocked = 'none'
  tracker.reset(x, y)
}

function moveGesture(x: number, y: number, prevent?: () => void) {
  if (flyingDir.value) return
  const dx = x - startX
  const dy = y - startY

  if (gestureLocked === 'none') {
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
    if (Math.abs(dy) > Math.abs(dx) * 1.15) {
      gestureLocked = 'vertical'
      return
    }
    gestureLocked = 'horizontal'
    dragging.value = true
  }
  if (gestureLocked !== 'horizontal') return

  prevent?.()
  tracker.push(x, y)
  dragX.value = dx
  dragY.value = clamp(dy, -36, 36)
}

function endGesture() {
  if (!dragging.value) {
    gestureLocked = 'none'
    return
  }
  dragging.value = false
  gestureLocked = 'none'

  const { vx } = tracker.velocity()
  const projected = projectVelocity(dragX.value, vx)
  const commitRight = dragX.value > 78 || (dragX.value > 28 && projected > 110)
  const commitLeft = dragX.value < -78 || (dragX.value < -28 && projected < -110)

  if (commitRight) {
    triggerSwipe('right')
  } else if (commitLeft) {
    triggerSwipe('left')
  } else {
    dragX.value = 0
    dragY.value = 0
  }
}

function triggerSwipe(dir: 'left' | 'right') {
  if (flyingDir.value || props.items.length === 0) return
  const current = props.items[activeIndex.value]
  flyingDir.value = dir
  triggerHaptic('light')

  if (flyTimer) clearTimeout(flyTimer)
  flyTimer = setTimeout(() => {
    flyingDir.value = null
    dragX.value = 0
    dragY.value = 0

    if (dir === 'left') {
      emit('swipeLeft', current)
    } else {
      emit('swipeRight', current)
    }

    if (props.items.length > 1) {
      activeIndex.value = (activeIndex.value + 1) % props.items.length
      emit('change', props.items[activeIndex.value], activeIndex.value)
    }
  }, props.calm ? 80 : 220)
}

function onTouchStart(e: TouchEvent) {
  const t = e.touches?.[0]
  if (!t) return
  beginGesture(t.clientX, t.clientY)
}

function onTouchMove(e: TouchEvent) {
  const t = e.touches?.[0]
  if (!t) return
  moveGesture(t.clientX, t.clientY, () => {
    if (e.cancelable) e.preventDefault()
  })
}

function onTouchEnd() {
  endGesture()
}

/* #ifdef H5 */
function onWindowMouseMove(e: MouseEvent) {
  if (!mouseActive) return
  moveGesture(e.clientX, e.clientY)
}

function onWindowMouseUp() {
  if (!mouseActive) return
  mouseActive = false
  endGesture()
  window.removeEventListener('mousemove', onWindowMouseMove)
  window.removeEventListener('mouseup', onWindowMouseUp)
}
/* #endif */

function onMouseDown(e: MouseEvent) {
  /* #ifdef H5 */
  if (e.button !== 0) return
  const target = e.target as HTMLElement | null
  if (target?.closest('button, a')) return
  mouseActive = true
  beginGesture(e.clientX, e.clientY)
  window.addEventListener('mousemove', onWindowMouseMove)
  window.addEventListener('mouseup', onWindowMouseUp)
  /* #endif */
}

onBeforeUnmount(() => {
  if (flyTimer) clearTimeout(flyTimer)
  /* #ifdef H5 */
  window.removeEventListener('mousemove', onWindowMouseMove)
  window.removeEventListener('mouseup', onWindowMouseUp)
  /* #endif */
})
</script>

<style scoped lang="scss">
.fan-deck {
  position: relative;
  margin-bottom: 14px;
  user-select: none;
}

.fan-deck__stage {
  position: relative;
  min-height: 178px;
  padding: 6px 4px 18px;
}

.fan-deck__card {
  position: absolute;
  left: 0;
  right: 0;
  top: 4px;
  border-radius: var(--radius-card);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  box-shadow: 0 10px 26px rgba(15, 23, 42, 0.08);
  will-change: transform, opacity;
  overflow: hidden;
}

.fan-deck__card.is-top {
  position: relative;
  cursor: grab;
  touch-action: pan-y;
}

.fan-deck__card.is-dragging {
  cursor: grabbing;
  box-shadow: 0 18px 36px rgba(15, 23, 42, 0.14);
}

.fan-badge {
  position: absolute;
  top: 12px;
  z-index: 4;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  font-size: 11.5px;
  font-weight: 700;
  pointer-events: none;
}

.fan-badge--left {
  right: 12px;
  background: rgba(245, 158, 11, 0.14);
  color: var(--q3);
  border: 1px solid rgba(245, 158, 11, 0.32);
}

.fan-badge--right {
  left: 12px;
  background: rgba(59, 111, 245, 0.14);
  color: var(--brand);
  border: 1px solid rgba(59, 111, 245, 0.32);
}

.fan-deck__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
  padding: 0 2px;
}

.fan-nav-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  cursor: pointer;
}

.fan-nav-btn--right {
  background: var(--brand-soft);
  color: var(--brand);
}

.fan-dots {
  display: flex;
  align-items: center;
  gap: 5px;
}

.fan-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--border-strong);
  transition: width 200ms ease, background 200ms ease;
}

.fan-dot.is-active {
  width: 16px;
  background: var(--brand);
}

.fan-count {
  margin-left: 4px;
  font-size: 11.5px;
  color: var(--text-muted);
}
</style>
