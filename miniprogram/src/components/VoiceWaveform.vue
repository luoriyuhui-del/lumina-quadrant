<template>
  <view
    class="vw-panel"
    :class="{
      'is-collapsing': collapsing,
      'is-silent': isSilent && !collapsing && !cancelling,
      'is-cancelling': cancelling,
    }"
  >
    <view class="vw-top">
      <view class="vw-bars">
        <view class="vw-midline" />
        <view
          v-for="(ratio, idx) in bars"
          :key="idx"
          class="vw-bar"
          :style="{ height: `${barHeightPx(ratio)}px` }"
        />
      </view>
      <view class="vw-ctrl">
        <text class="vw-timer num">0:{{ String(seconds).padStart(2, '0') }}</text>
        <text class="vw-badge" :class="{ 'is-cancel': cancelling }">
          {{ cancelling ? '松开取消' : '松开结束' }}
        </text>
      </view>
    </view>

    <view class="vw-transcript">
      <text v-if="cancelling" class="vw-prompt vw-prompt--cancel">
        松开手指，取消本次语音
      </text>
      <view v-else-if="hasText" class="vw-text">
        <text v-if="confirmedText" class="vw-confirmed">{{ confirmedText }}</text>
        <text v-if="interimText" class="vw-interim">{{ interimText }}</text>
      </view>
      <text v-else class="vw-prompt">请说话 · 上滑取消</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'

const BAR_COUNT = 24
const REST_HEIGHT = 2
const MAX_HEIGHT = 30
const SMOOTHING = 0.25

const props = defineProps<{
  stream?: MediaStream | null
  collapsing: boolean
  cancelling?: boolean
  seconds: number
  confirmedText: string
  interimText: string
  /** 小程序端无 Web Audio 时可选传入实时音量 [0, 1] */
  level?: number
}>()

const bars = ref<number[]>(new Array<number>(BAR_COUNT).fill(0))
const isSilent = ref(true)
const hasText = computed(() => Boolean(props.confirmedText.trim() || props.interimText.trim()))

const envelope = (() => {
  const out: number[] = []
  for (let i = 0; i < BAR_COUNT; i += 1) {
    const x = (i + 0.5) / BAR_COUNT
    const dist = (x - 0.5) / 0.31
    out.push(0.32 + 0.68 * Math.exp(-(dist * dist)))
  }
  return out
})()

function barHeightPx(ratio: number): string {
  if (props.collapsing) return String(REST_HEIGHT)
  return (REST_HEIGHT + ratio * (MAX_HEIGHT - REST_HEIGHT)).toFixed(1)
}

// #ifdef H5
let rafId = 0
let audioCtx: AudioContext | null = null
let analyser: AnalyserNode | null = null
let sourceNode: MediaStreamAudioSourceNode | null = null
let timeData: Uint8Array<ArrayBuffer> | null = null
let freqData: Uint8Array<ArrayBuffer> | null = null
let lastTs = 0

function cleanupAudio() {
  if (rafId) {
    cancelAnimationFrame(rafId)
    rafId = 0
  }
  try {
    sourceNode?.disconnect()
  } catch {
    // ignore
  }
  sourceNode = null
  analyser = null
  if (audioCtx) {
    void audioCtx.close().catch(() => {})
    audioCtx = null
  }
}

function startAnalyserLoop(mediaStream: MediaStream | null | undefined) {
  cleanupAudio()
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (mediaStream && AudioCtor) {
    try {
      audioCtx = new AudioCtor()
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {})
      }
      sourceNode = audioCtx.createMediaStreamSource(mediaStream)
      analyser = audioCtx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.5
      sourceNode.connect(analyser)
      timeData = new Uint8Array(analyser.fftSize)
      freqData = new Uint8Array(analyser.frequencyBinCount)
    } catch {
      analyser = null
    }
  }

  lastTs = performance.now()
  const tick = (now: number) => {
    const dt = Math.max(4, Math.min(50, now - lastTs))
    lastTs = now
    const alpha = 1 - Math.pow(1 - SMOOTHING, dt / 16.67)

    let targets: number[] = new Array<number>(BAR_COUNT).fill(0)
    let silent = true

    if (!props.collapsing && analyser && timeData && freqData) {
      analyser.getByteTimeDomainData(timeData)
      analyser.getByteFrequencyData(freqData)
      let sumSq = 0
      for (let i = 0; i < timeData.length; i += 1) {
        const c = (timeData[i] - 128) / 128
        sumSq += c * c
      }
      const rms = Math.sqrt(sumSq / timeData.length)
      const level = Math.max(0, Math.min(1, (rms - 0.016) / 0.19))
      silent = level < 0.03
      if (!silent) {
        const half = Math.ceil(BAR_COUNT / 2)
        const usable = Math.min(freqData.length, 48)
        targets = envelope.map((env, i) => {
          const dist = Math.abs(i - (BAR_COUNT - 1) / 2) / half
          const bin = Math.min(usable - 1, Math.max(1, Math.floor(dist * (usable - 2)) + 1))
          const fe = (freqData?.[bin] ?? 0) / 255
          return Math.max(0.06, Math.min(1, (level * 0.68 + fe * 0.45) * env * 1.18))
        })
      }
    }

    bars.value = bars.value.map((prev, i) => {
      const next = prev + (targets[i] - prev) * alpha
      return next < 0.004 && targets[i] === 0 ? 0 : next
    })
    isSilent.value = silent
    rafId = requestAnimationFrame(tick)
  }

  rafId = requestAnimationFrame(tick)
}

watch(
  () => props.stream,
  (s) => {
    startAnalyserLoop(s)
  },
  { immediate: true },
)

onUnmounted(() => {
  cleanupAudio()
})
// #endif

// #ifndef H5
let mpTimer: ReturnType<typeof setInterval> | null = null
let mpPhase = 0

function startMpLoop() {
  if (mpTimer) clearInterval(mpTimer)
  mpTimer = setInterval(() => {
    mpPhase += 0.25
    const lv = props.collapsing ? 0 : Math.max(0, Math.min(1, props.level ?? 0))
    const silent = lv < 0.03
    isSilent.value = silent
    const targets = silent
      ? new Array<number>(BAR_COUNT).fill(0)
      : envelope.map((env, i) => {
          const ripple = 0.78 + 0.22 * Math.sin(mpPhase + i * 0.55)
          return Math.min(1, lv * env * ripple)
        })
    bars.value = bars.value.map((prev, i) => {
      const next = prev + (targets[i] - prev) * SMOOTHING
      return next < 0.004 && targets[i] === 0 ? 0 : next
    })
  }, 33)
}

startMpLoop()

onUnmounted(() => {
  if (mpTimer) {
    clearInterval(mpTimer)
    mpTimer = null
  }
})
// #endif
</script>

<style scoped lang="scss">
.vw-panel {
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--ai-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: opacity 200ms ease, transform 200ms cubic-bezier(0.4, 0, 0.2, 1);
}

.vw-panel.is-collapsing {
  opacity: 0;
  transform: scaleY(0.9);
  pointer-events: none;
}

.vw-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.vw-bars {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2.5px;
}

.vw-midline {
  position: absolute;
  left: 4%;
  right: 4%;
  top: 50%;
  height: 1px;
  background: var(--border-hair);
  transform: translateY(-50%);
}

.vw-bar {
  position: relative;
  z-index: 1;
  width: 2.5px;
  min-height: 2px;
  border-radius: 999px;
  background: var(--ai-accent);
  transition: background-color 180ms ease;
}

.vw-panel.is-silent .vw-bar {
  background: var(--border-strong);
}

.vw-panel.is-collapsing .vw-bar {
  height: 2px !important;
  transition: height 200ms cubic-bezier(0.4, 0, 0.2, 1);
}

.vw-panel.is-cancelling {
  border-color: var(--danger-border);
  background: var(--danger-soft);
}

.vw-panel.is-cancelling .vw-bar {
  background: var(--danger);
}

.vw-ctrl {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.vw-timer {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-muted);
}

.vw-badge {
  padding: 3px 9px;
  border-radius: var(--radius-pill);
  background: var(--ai-surface);
  color: var(--ai-accent);
  font-size: 11px;
  font-weight: 600;
}

.vw-badge.is-cancel {
  background: var(--danger-soft);
  color: var(--danger);
}

.vw-transcript {
  padding-top: 6px;
  border-top: 1px dashed var(--border-hair);
  min-height: 18px;
}

.vw-prompt {
  display: block;
  text-align: center;
  font-size: 12px;
  color: var(--text-muted);
  letter-spacing: 0.04em;
}

.vw-prompt--cancel {
  color: var(--danger);
  font-weight: 600;
}

.vw-text {
  font-size: 13px;
  line-height: 1.45;
  word-break: break-word;
}

.vw-confirmed {
  color: var(--text-primary);
  font-weight: 500;
}

.vw-interim {
  color: var(--text-muted);
  opacity: 0.65;
}
</style>
