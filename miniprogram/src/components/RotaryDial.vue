<template>
  <view
    :id="dialId"
    class="mp-dial"
    :class="{ 'is-dragging': dragging }"
    @touchstart.stop.prevent="onTouchStart"
    @touchmove.stop.prevent="onTouchMove"
    @touchend.stop="onEnd"
    @touchcancel.stop="onEnd"
    @mousedown.stop.prevent="onMouseDown"
  >
    <view class="mp-dial__arc" :style="arcStyle">
      <view class="mp-dial__inner">
        <text class="mp-dial__num num">{{ modelValue }}</text>
        <text class="mp-dial__unit">分钟 · 旋转调时</text>
      </view>
    </view>
    <view class="mp-dial__needle-wrap" :style="needleStyle">
      <view class="mp-dial__needle-dot" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, onUnmounted, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue: number
    min?: number
    max?: number
    snaps?: number[]
  }>(),
  {
    min: 2,
    max: 90,
    snaps: () => [2, 15, 25, 45, 60],
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: number]
}>()

const instance = getCurrentInstance()
const dialId = `mp-dial-${Math.random().toString(36).slice(2, 8)}`
const dragging = ref(false)
const center = ref({ cx: 0, cy: 0 })

const START_DEG = 225 // 左下起点（与 Web -135° 一致）
const SWEEP_DEG = 270

const ratio = computed(() =>
  Math.max(0, Math.min(1, (props.modelValue - props.min) / Math.max(1, props.max - props.min))),
)

const activeDeg = computed(() => Math.round(ratio.value * SWEEP_DEG))

const arcStyle = computed(() => ({
  background: `conic-gradient(from ${START_DEG}deg at 50% 50%, var(--brand) 0deg, var(--brand) ${activeDeg.value}deg, var(--bg-subtle) ${activeDeg.value}deg, var(--bg-subtle) ${SWEEP_DEG}deg, transparent ${SWEEP_DEG}deg)`,
}))

const needleStyle = computed(() => ({
  transform: `rotate(${-135 + ratio.value * SWEEP_DEG}deg)`,
}))

function measureCenter(cb?: () => void) {
  try {
    const query = uni.createSelectorQuery().in(instance?.proxy)
    query
      .select(`#${dialId}`)
      .boundingClientRect((rect) => {
        const box = Array.isArray(rect) ? rect[0] : rect
        if (box && box.width && box.height) {
          center.value = {
            cx: (box.left ?? 0) + box.width / 2,
            cy: (box.top ?? 0) + box.height / 2,
          }
        }
        cb?.()
      })
      .exec()
  } catch {
    cb?.()
  }
}

function updateByPoint(clientX: number, clientY: number) {
  const { cx, cy } = center.value
  if (cx === 0 && cy === 0) return
  const deg = (Math.atan2(clientX - cx, -(clientY - cy)) * 180) / Math.PI
  const clamped = Math.max(-135, Math.min(135, deg))
  const nextRatio = (clamped + 135) / SWEEP_DEG
  let next = Math.round(props.min + nextRatio * (props.max - props.min))
  const snap = props.snaps.find((m) => Math.abs(m - next) <= 1)
  if (snap !== undefined) next = snap
  if (next !== props.modelValue) {
    emit('update:modelValue', next)
    if (snap !== undefined) {
      try {
        uni.vibrateShort({ type: 'light' } as UniApp.VibrateShortOptions)
      } catch {
        // ignore
      }
    }
  }
}

function onTouchStart(event: TouchEvent) {
  const touch = event.touches?.[0]
  if (!touch) return
  dragging.value = true
  measureCenter(() => updateByPoint(touch.clientX, touch.clientY))
}

function onTouchMove(event: TouchEvent) {
  if (!dragging.value) return
  const touch = event.touches?.[0]
  if (!touch) return
  updateByPoint(touch.clientX, touch.clientY)
}

function onWindowMouseMove(event: MouseEvent) {
  if (!dragging.value) return
  updateByPoint(event.clientX, event.clientY)
}

function onWindowMouseUp() {
  onEnd()
}

function onMouseDown(event: MouseEvent) {
  dragging.value = true
  measureCenter(() => updateByPoint(event.clientX, event.clientY))
  if (typeof window !== 'undefined') {
    window.addEventListener('mousemove', onWindowMouseMove)
    window.addEventListener('mouseup', onWindowMouseUp)
  }
}

function onEnd() {
  dragging.value = false
  if (typeof window !== 'undefined') {
    window.removeEventListener('mousemove', onWindowMouseMove)
    window.removeEventListener('mouseup', onWindowMouseUp)
  }
}

onMounted(() => {
  measureCenter()
})

onUnmounted(() => {
  onEnd()
})
</script>

<style scoped lang="scss">
.mp-dial {
  position: relative;
  width: 196px;
  height: 196px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  user-select: none;
  cursor: grab;
}

.mp-dial.is-dragging {
  cursor: grabbing;
}

.mp-dial__arc {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  padding: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--shadow-card);
}

.mp-dial__inner {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.mp-dial__num {
  font-size: 46px;
  font-weight: 800;
  color: var(--text-primary);
  line-height: 1;
}

.mp-dial__unit {
  font-size: 11.5px;
  color: var(--text-muted);
}

.mp-dial__needle-wrap {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.mp-dial__needle-dot {
  position: absolute;
  top: 20px;
  left: 50%;
  width: 10px;
  height: 10px;
  margin-left: -5px;
  border-radius: 999px;
  background: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-soft);
}
</style>
