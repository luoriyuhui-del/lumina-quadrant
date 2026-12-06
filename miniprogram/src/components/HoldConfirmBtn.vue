<template>
  <view
    :id="btnId"
    class="hold-btn"
    :class="[
      `hold-btn--${variant}`,
      { 'is-holding': holding, 'is-disabled': disabled || loading },
    ]"
    :style="ringStyle"
    @touchstart.stop.prevent="startHold"
    @touchend.stop="cancelHold"
    @touchcancel.stop="cancelHold"
    @mousedown.stop.prevent="startHold"
    @mouseup.stop="cancelHold"
    @mouseleave.stop="cancelHold"
  >
    <view class="hold-btn__inner">
      <text class="hold-btn__label">
        {{ loading ? loadingLabel : holding ? holdingLabel : label }}
      </text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, onUnmounted, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    label?: string
    holdingLabel?: string
    loadingLabel?: string
    durationMs?: number
    variant?: 'danger' | 'soft'
    disabled?: boolean
    loading?: boolean
  }>(),
  {
    label: '按住确认',
    holdingLabel: '继续按住',
    loadingLabel: '处理中…',
    durationMs: 1200,
    variant: 'danger',
    disabled: false,
    loading: false,
  },
)

const emit = defineEmits<{
  confirm: []
}>()

const instance = getCurrentInstance()
const btnId = `hold-btn-${Math.random().toString(36).slice(2, 8)}`

const holding = ref(false)
const progressDeg = ref(0)
const btnWidth = ref(168)
const btnHeight = ref(40)
let startedAt = 0
let tickTimer: ReturnType<typeof setInterval> | null = null
let triggered = false

/**
 * 将线性周长进度 ratio (0..1) 映射为精确的圆心顺时针角度 (0..360deg)。
 * 起点为顶部正中 (0, -b)，保证指示线在直边与四个拐角处都以恒定像素速度匀速走动，
 * 彻底消除宽扁按钮用等角速度扫描时在左右拐角瞬间加速的突兀感。
 */
function perimeterProgressToDeg(ratio: number, w: number, h: number): number {
  if (ratio <= 0) return 0
  if (ratio >= 1) return 360
  const a = Math.max(1, w / 2)
  const b = Math.max(1, h / 2)
  const perimeter = 2 * w + 2 * h
  const s = ratio * perimeter

  let x = 0
  let y = -b
  if (s <= a) {
    // 顶部右半边
    x = s
    y = -b
  } else if (s <= a + 2 * b) {
    // 右侧竖边
    x = a
    y = -b + (s - a)
  } else if (s <= 3 * a + 2 * b) {
    // 底边（右 -> 左）
    x = a - (s - a - 2 * b)
    y = b
  } else if (s <= 3 * a + 4 * b) {
    // 左侧竖边（下 -> 上）
    x = -a
    y = b - (s - 3 * a - 2 * b)
  } else {
    // 顶部左半边（左 -> 正中）
    x = -a + (s - 3 * a - 4 * b)
    y = -b
  }

  const deg = (Math.atan2(x, -y) * 180) / Math.PI
  return deg < 0 ? deg + 360 : deg
}

function measureBox() {
  try {
    const query = uni.createSelectorQuery().in(instance?.proxy)
    query
      .select(`#${btnId}`)
      .boundingClientRect((rect) => {
        const box = Array.isArray(rect) ? rect[0] : rect
        if (box && box.width && box.height) {
          btnWidth.value = box.width
          btnHeight.value = box.height
        }
      })
      .exec()
  } catch {
    // fallback to default compact pill size
  }
}

onMounted(() => {
  measureBox()
})

const ringColor = computed(() =>
  props.variant === 'danger' ? 'var(--danger)' : 'var(--brand)',
)

const trackColor = computed(() =>
  props.variant === 'danger' ? 'rgba(239, 68, 68, 0.22)' : 'var(--border-strong)',
)

const ringStyle = computed(() => ({
  background: `conic-gradient(from 0deg at 50% 50%, ${ringColor.value} ${progressDeg.value.toFixed(2)}deg, ${trackColor.value} ${progressDeg.value.toFixed(2)}deg)`,
}))

function stopLoop() {
  if (tickTimer !== null) {
    clearInterval(tickTimer)
    tickTimer = null
  }
}

function startHold() {
  if (props.disabled || props.loading || holding.value) return
  measureBox()
  triggered = false
  holding.value = true
  startedAt = Date.now()
  progressDeg.value = perimeterProgressToDeg(0.005, btnWidth.value, btnHeight.value)
  stopLoop()

  tickTimer = setInterval(() => {
    const elapsed = Date.now() - startedAt
    const ratio = Math.min(1, elapsed / props.durationMs)
    progressDeg.value = perimeterProgressToDeg(ratio, btnWidth.value, btnHeight.value)
    if (ratio >= 1 && !triggered) {
      triggered = true
      stopLoop()
      holding.value = false
      progressDeg.value = 0
      try {
        uni.vibrateShort({ type: 'medium' } as UniApp.VibrateShortOptions)
      } catch {
        // H5 / unsupported platform fallback
      }
      emit('confirm')
    }
  }, 16)
}

function cancelHold() {
  if (!holding.value) return
  stopLoop()
  holding.value = false
  progressDeg.value = 0
}

onUnmounted(() => {
  stopLoop()
})
</script>

<style scoped lang="scss">
.hold-btn {
  position: relative;
  display: inline-flex;
  align-self: center;
  min-width: 152px;
  max-width: 220px;
  padding: 2px;
  border-radius: 999px;
  transition: transform 140ms ease;
  user-select: none;
  -webkit-user-select: none;
  cursor: pointer;
}

.hold-btn.is-holding {
  transform: scale(0.97);
}

.hold-btn.is-disabled {
  opacity: 0.55;
  pointer-events: none;
}

.hold-btn__inner {
  width: 100%;
  min-height: 38px;
  padding: 0 22px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
}

.hold-btn--danger .hold-btn__inner {
  background: var(--danger-soft);
  color: var(--danger);
}

.hold-btn--soft .hold-btn__inner {
  background: var(--bg-subtle);
  color: var(--text-primary);
}

.hold-btn__label {
  line-height: 1.2;
}
</style>
