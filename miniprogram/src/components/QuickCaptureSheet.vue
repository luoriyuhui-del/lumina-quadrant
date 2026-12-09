<template>
  <view v-if="ui.captureOpen" class="sheet-mask">
    <view class="sheet-backdrop" @tap="close" />
    <view class="sheet-panel">
      <view class="sheet-handle" />
      <view class="capture-head">
        <view class="mode-switch">
          <view
            class="mode-switch__item"
            :class="{ 'is-on': mode === 'quick' }"
            @tap="mode = 'quick'"
          >
            速记直入
          </view>
          <view
            class="mode-switch__item mode-switch__item--ai"
            :class="{ 'is-on': mode === 'ai' }"
            @tap="mode = 'ai'"
          >
            <wd-icon name="star-on" size="13px" :color="mode === 'ai' ? '#ffffff' : 'var(--ai-accent)'" />
            AI 智能拆解
          </view>
        </view>
        <view class="sheet-close" @tap="close">
          <wd-icon name="close" size="18px" color="var(--text-muted)" />
        </view>
      </view>

      <view v-if="mode === 'quick'" class="quick-form">
        <textarea
          v-model="quickTitle"
          class="sheet-textarea"
          placeholder="写下要做的事，支持先记一句再细化…"
          placeholder-style="color: #94a3b8; font-size: 14.5px;"
          :maxlength="200"
          :fixed="true"
          :cursor-spacing="24"
          :disable-default-padding="true"
        />
        <input
          v-model="quickStep"
          class="sheet-input"
          placeholder="可选：2 分钟能开始的第一步（例如：先打开文档写三行）"
          placeholder-style="color: #94a3b8; font-size: 13.5px;"
          :maxlength="200"
          :cursor-spacing="20"
          always-embed
        />
        <view class="quad-grid">
          <view
            v-for="q in QUADRANT_META"
            :key="q.id"
            class="quad-option tap-scale"
            :class="[`quad-option--${q.id}`, { 'is-selected': selectedQuadrant === q.id }]"
            @tap="selectedQuadrant = q.id"
          >
            <text class="quad-option__code">{{ q.id }}</text>
            <text class="quad-option__title">{{ q.title }}</text>
          </view>
        </view>
        <view class="sheet-footer">
          <button
            class="pill-btn pill-btn--primary full-btn tap-scale"
            :disabled="busy"
            @tap="submitQuick"
          >
            {{ busy ? '正在入格…' : `放入 ${selectedQuadrant}` }}
          </button>
        </view>
      </view>

      <view v-else class="ai-form">
        <textarea
          v-model="aiText"
          class="sheet-textarea sheet-textarea--tall"
          placeholder="说或写一段待办，AI 自动分象限并生成 2 分钟第一步…"
          placeholder-style="color: #94a3b8; font-size: 14px;"
          :maxlength="1000"
          :fixed="true"
          :cursor-spacing="24"
          :disable-default-padding="true"
        />
        <VoiceWaveform
          v-if="voiceState === 'listening' || voiceState === 'collapsing'"
          :stream="voiceStream"
          :collapsing="voiceState === 'collapsing'"
          :cancelling="voiceCancelling"
          :seconds="voiceSeconds"
          :confirmed-text="voiceConfirmed"
          :interim-text="voiceInterim"
          :level="mpVoiceLevel"
        />
        <view class="voice-bar">
          <view
            class="voice-hold-btn"
            :class="{
              'is-listening': voiceState === 'listening' && !voiceCancelling,
              'is-cancelling': voiceState === 'listening' && voiceCancelling,
              'is-busy':
                voiceState === 'requesting' ||
                voiceState === 'collapsing' ||
                voiceState === 'transcribing' ||
                busy,
            }"
            role="button"
            aria-label="按住说话"
            @touchstart.prevent="onVoiceTouchStart"
            @touchmove.prevent="onVoiceTouchMove"
            @touchend.prevent="onVoicePressEnd"
            @touchcancel.prevent="onVoicePressCancel"
            @mousedown.prevent="onVoiceMouseDown"
          >
            <text class="voice-dot" />
            <text class="voice-hold-label">
              {{
                voiceState === 'requesting'
                  ? '请求麦克风权限…'
                  : voiceState === 'listening'
                    ? voiceCancelling
                      ? '松开取消'
                      : `松开结束 · 上滑取消  0:${String(voiceSeconds).padStart(2, '0')}`
                    : voiceState === 'transcribing'
                      ? '正在转写…'
                      : '按住 说话'
              }}
            </text>
          </view>
          <text v-if="voiceHint" class="voice-sample" @tap="useSampleVoice">
            填入示例
          </text>
        </view>
        <button
          class="pill-btn pill-btn--ai full-btn tap-scale"
          :disabled="busy || voiceState === 'transcribing'"
          @tap="runAiParse"
        >
          {{ busy ? '正在智能分诊…' : 'AI 拆解并分象限' }}
        </button>

        <view v-if="drafts.length > 0" class="draft-section">
          <view class="draft-section__head">
            <text class="draft-section__title">
              {{ engineMode === 'LIVE' ? 'AI 拆解建议' : '演示引擎拆解' }} · 共 {{ drafts.length }} 项
            </text>
            <text class="draft-section__sub">可勾选微调后一键入格</text>
          </view>

          <view
            v-for="item in drafts"
            :key="item.uid"
            class="draft-card"
            :class="{ 'is-off': !item.checked }"
          >
            <view class="draft-card__top">
              <view
                class="draft-check"
                :class="{ 'is-on': item.checked }"
                @tap="item.checked = !item.checked"
              >
                <wd-icon v-if="item.checked" name="check" size="12px" color="#ffffff" />
              </view>
              <input v-model="item.title" class="draft-title-input" />
              <text
                class="q-badge"
                :class="`q-badge--${item.quadrant}`"
                @tap="cycleQuadrant(item)"
              >
                {{ item.quadrant }} ↻
              </text>
            </view>
            <text class="draft-rationale">{{ item.rationale }}</text>
            <view class="draft-step-row">
              <text class="draft-step-arrow">▸</text>
              <input v-model="item.firstStep" class="draft-step-input" placeholder="2 分钟第一步" />
            </view>
            <view class="draft-meta">
              <text v-if="item.plannedDate">计划 {{ item.plannedDate }}</text>
              <text v-if="item.estimateMinutes">{{ item.estimateMinutes }} 分钟</text>
            </view>
          </view>

          <button
            class="pill-btn pill-btn--primary full-btn tap-scale"
            :disabled="savingBatch"
            @tap="confirmBatch"
          >
            {{ savingBatch ? '正在入格…' : `确认入格（${checkedCount} 项）` }}
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { generateMpIdempotencyKey, isMpNetworkError } from '@/api/http'
import { luminaApi } from '@/api/lumina'
import type { CreateTaskPayload, ParsedTaskDraft, Quadrant } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { QUADRANT_FLAGS, QUADRANT_META, todayInShanghai } from '@/utils/dates'
import { enqueueMpOfflineTask } from '@/utils/offlineOutbox'
import VoiceWaveform from '@/components/VoiceWaveform.vue'

const SAMPLE_VOICE_TEXT =
  '今晚前要把项目评审 PPT 发出去；这周抽空练两次背；顺便下班取一下快递'

const emit = defineEmits<{
  saved: []
}>()

const auth = useAuthStore()
const ui = useUiStore()
const mode = ref<'quick' | 'ai'>('quick')
const quickTitle = ref('')
const quickStep = ref('')
const selectedQuadrant = ref<Quadrant>('Q2')
const aiText = ref('')
const busy = ref(false)
const savingBatch = ref(false)
const engineMode = ref<'LIVE' | 'DEMO_FALLBACK'>('DEMO_FALLBACK')
const voiceState = ref<'idle' | 'requesting' | 'listening' | 'collapsing' | 'transcribing'>('idle')
const voiceCancelling = ref(false)
const voiceSeconds = ref(0)
const voiceHint = ref(false)
const voiceConfirmed = ref('')
const voiceInterim = ref('')
const mpVoiceLevel = ref(0)
const voiceStream = shallowRef<MediaStream | null>(null)
const CANCEL_SLIDE_PX = 52
let voiceTimer: ReturnType<typeof setInterval> | null = null
let collapseTimer: ReturnType<typeof setTimeout> | null = null
let activeStopper: ((cancelled: boolean) => void) | null = null
let isPressing = false
let pressStartY = 0
let baseAiText = ''
let latestSpoken = ''

function hapticLight() {
  if (ui.calmMode) return
  try {
    uni.vibrateShort?.({ type: 'light' })
  } catch {
    // ignore unsupported platform
  }
}

function clearVoiceTimer() {
  if (voiceTimer) {
    clearInterval(voiceTimer)
    voiceTimer = null
  }
}

function clearCollapseTimer() {
  if (collapseTimer) {
    clearTimeout(collapseTimer)
    collapseTimer = null
  }
}

function startVoiceTimer() {
  clearVoiceTimer()
  voiceSeconds.value = 0
  voiceTimer = setInterval(() => {
    voiceSeconds.value += 1
  }, 1000)
}

function releaseVoiceStream() {
  const s = voiceStream.value
  if (s) {
    s.getTracks().forEach((t) => {
      try {
        t.stop()
      } catch {
        // ignore
      }
    })
    voiceStream.value = null
  }
}

function mergeVoiceText(spoken: string): string {
  const clean = spoken.trim()
  const base = baseAiText.trim()
  if (!clean) return base
  if (!base) return clean
  return `${base} ${clean}`
}

function leaveVoiceTextEditable(spoken: string, cancelled = false) {
  if (cancelled) {
    aiText.value = baseAiText
    uni.showToast({ title: '已取消语音输入', icon: 'none' })
  } else {
    const merged = mergeVoiceText(spoken)
    if (merged) {
      aiText.value = merged
      uni.showToast({ title: '语音已填入，可自由编辑', icon: 'none' })
    }
  }
  voiceConfirmed.value = ''
  voiceInterim.value = ''
  voiceCancelling.value = false
  mpVoiceLevel.value = 0
  latestSpoken = ''
}

function collapseWave200ms(
  spoken: string,
  cancelled = false,
  afterCollapse?: () => void,
) {
  clearVoiceTimer()
  releaseVoiceStream()
  voiceState.value = 'collapsing'
  clearCollapseTimer()
  collapseTimer = setTimeout(() => {
    collapseTimer = null
    if (afterCollapse) {
      afterCollapse()
    } else {
      voiceState.value = 'idle'
      leaveVoiceTextEditable(spoken, cancelled)
    }
  }, 200)
}

// #ifdef H5
let mouseMoveListener: ((e: MouseEvent) => void) | null = null
let mouseUpListener: (() => void) | null = null

function detachMouseListeners() {
  if (mouseMoveListener) {
    window.removeEventListener('mousemove', mouseMoveListener)
    mouseMoveListener = null
  }
  if (mouseUpListener) {
    window.removeEventListener('mouseup', mouseUpListener)
    mouseUpListener = null
  }
}
// #endif

function stopVoiceResources() {
  isPressing = false
  // #ifdef H5
  detachMouseListeners()
  // #endif
  clearVoiceTimer()
  clearCollapseTimer()
  if (activeStopper) {
    const fn = activeStopper
    activeStopper = null
    fn(true)
  }
  releaseVoiceStream()
  voiceConfirmed.value = ''
  voiceInterim.value = ''
  voiceCancelling.value = false
  mpVoiceLevel.value = 0
  voiceState.value = 'idle'
}

onUnmounted(() => {
  stopVoiceResources()
})

function useSampleVoice() {
  baseAiText = ''
  voiceHint.value = false
  leaveVoiceTextEditable(SAMPLE_VOICE_TEXT, false)
}

function updateSlideCancel(currentY: number) {
  if (!isPressing || voiceState.value !== 'listening') return
  const pulledUp = pressStartY - currentY
  const nextCancel = pulledUp >= CANCEL_SLIDE_PX
  if (nextCancel !== voiceCancelling.value) {
    voiceCancelling.value = nextCancel
    hapticLight()
  }
}

function onVoiceTouchStart(e: TouchEvent) {
  const y = e.touches?.[0]?.clientY ?? 0
  void startHoldVoice(y)
}

function onVoiceTouchMove(e: TouchEvent) {
  const y = e.touches?.[0]?.clientY
  if (typeof y === 'number') {
    updateSlideCancel(y)
  }
}

function onVoicePressEnd() {
  finishHoldVoice(voiceCancelling.value)
}

function onVoicePressCancel() {
  finishHoldVoice(true)
}

function onVoiceMouseDown(e: MouseEvent) {
  // #ifdef H5
  detachMouseListeners()
  mouseMoveListener = (moveEvt: MouseEvent) => {
    updateSlideCancel(moveEvt.clientY)
  }
  mouseUpListener = () => {
    detachMouseListeners()
    finishHoldVoice(voiceCancelling.value)
  }
  window.addEventListener('mousemove', mouseMoveListener)
  window.addEventListener('mouseup', mouseUpListener)
  void startHoldVoice(e.clientY)
  // #endif
}

function finishHoldVoice(cancelled: boolean) {
  if (!isPressing) return
  isPressing = false
  // #ifdef H5
  detachMouseListeners()
  // #endif

  // 仍在等待系统权限弹窗时松手：交给 startHoldVoice 授权回调安全清理
  if (voiceState.value === 'requesting') {
    voiceCancelling.value = false
    return
  }
  if (voiceState.value !== 'listening') {
    voiceCancelling.value = false
    return
  }

  const fn = activeStopper
  activeStopper = null
  if (fn) {
    fn(cancelled)
  } else {
    collapseWave200ms(latestSpoken, cancelled)
  }
}

async function startHoldVoice(startY: number) {
  if (
    busy.value ||
    voiceState.value !== 'idle'
  ) {
    return
  }

  isPressing = true
  pressStartY = startY
  voiceCancelling.value = false
  voiceHint.value = false
  voiceConfirmed.value = ''
  voiceInterim.value = ''
  latestSpoken = ''
  baseAiText = aiText.value

  // #ifdef H5
  if (!navigator.mediaDevices?.getUserMedia) {
    isPressing = false
    detachMouseListeners()
    voiceHint.value = true
    uni.showToast({ title: '当前浏览器不支持麦克风，可点填入示例', icon: 'none' })
    return
  }

  // 先请求麦克风权限，通过后再展示 24 根实时音量波形
  voiceState.value = 'requesting'
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch {
    isPressing = false
    detachMouseListeners()
    voiceState.value = 'idle'
    voiceHint.value = true
    uni.showToast({ title: '麦克风权限未开启', icon: 'none' })
    return
  }

  // 若首次弹出系统权限框导致手指松开，拿到权限后不偷偷录音，礼貌提示再次按住即可
  if (!isPressing) {
    stream.getTracks().forEach((t) => {
      try {
        t.stop()
      } catch {
        // ignore
      }
    })
    voiceState.value = 'idle'
    uni.showToast({ title: '麦克风已就绪，按住按钮即可说话', icon: 'none' })
    return
  }

  voiceStream.value = stream

  const win = window as unknown as {
    SpeechRecognition?: new () => {
      lang: string
      continuous: boolean
      interimResults: boolean
      onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
      onerror: ((e: { error: string }) => void) | null
      onend: (() => void) | null
      start: () => void
      stop: () => void
      abort: () => void
    }
    webkitSpeechRecognition?: new () => {
      lang: string
      continuous: boolean
      interimResults: boolean
      onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
      onerror: ((e: { error: string }) => void) | null
      onend: (() => void) | null
      start: () => void
      stop: () => void
      abort: () => void
    }
  }
  const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition
  if (SpeechCtor) {
    const recognition = new SpeechCtor()
    recognition.lang = 'zh-CN'
    recognition.continuous = true
    recognition.interimResults = true

    recognition.onresult = (event) => {
      let confirmed = ''
      let interim = ''
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i]
        const piece = res?.[0]?.transcript ?? ''
        if (res?.isFinal) confirmed += piece
        else interim += piece
      }
      voiceConfirmed.value = confirmed
      voiceInterim.value = interim
      latestSpoken = `${confirmed}${interim}`.trim()
      if (!voiceCancelling.value) {
        aiText.value = mergeVoiceText(latestSpoken)
      }
    }
    recognition.onerror = (event) => {
      if (event?.error === 'no-speech' || event?.error === 'aborted') return
      isPressing = false
      detachMouseListeners()
      clearVoiceTimer()
      activeStopper = null
      releaseVoiceStream()
      voiceCancelling.value = false
      voiceState.value = 'idle'
      voiceHint.value = true
      uni.showToast({ title: '原生语音受限，可点填入示例或改用键盘听写', icon: 'none' })
    }
    recognition.onend = () => {
      if (activeStopper) {
        isPressing = false
        detachMouseListeners()
        activeStopper = null
        collapseWave200ms(latestSpoken, voiceCancelling.value)
      }
    }
    try {
      hapticLight()
      voiceState.value = 'listening'
      startVoiceTimer()
      activeStopper = (cancelled: boolean) => {
        try {
          if (cancelled) recognition.abort()
          else recognition.stop()
        } catch {
          // ignore
        }
        collapseWave200ms(latestSpoken, cancelled)
      }
      recognition.start()
      return
    } catch {
      isPressing = false
      detachMouseListeners()
      clearVoiceTimer()
      releaseVoiceStream()
      voiceState.value = 'idle'
    }
  }

  isPressing = false
  detachMouseListeners()
  releaseVoiceStream()
  voiceState.value = 'idle'
  voiceHint.value = true
  uni.showToast({ title: '当前浏览器不支持原生语音，可点填入示例', icon: 'none' })
  return
  // #endif

  // #ifndef H5
  voiceState.value = 'requesting'
  try {
    await new Promise<void>((resolve, reject) => {
      uni.authorize({
        scope: 'scope.record',
        success: () => resolve(),
        fail: () => reject(new Error('denied')),
      })
    })
  } catch {
    isPressing = false
    voiceState.value = 'idle'
    voiceHint.value = true
    uni.showToast({ title: '请先在小程序设置中允许麦克风权限', icon: 'none' })
    return
  }

  if (!isPressing) {
    voiceState.value = 'idle'
    uni.showToast({ title: '麦克风已就绪，按住按钮即可说话', icon: 'none' })
    return
  }

  const recorder = uni.getRecorderManager()
  ensureMpRecorderListeners(recorder)
  mpCancelledFlag = false
  mpRecordingActive = true
  hapticLight()
  voiceState.value = 'listening'
  mpVoiceLevel.value = 0
  startVoiceTimer()

  activeStopper = (cancelled: boolean) => {
    mpCancelledFlag = cancelled
    try {
      recorder.stop()
    } catch {
      mpRecordingActive = false
      collapseWave200ms('', cancelled)
    }
  }
  recorder.start({ format: 'mp3', duration: 45000, frameSize: 4 })
  // #endif
}

let mpRecorderBound = false
let mpCancelledFlag = false
let mpRecordingActive = false

function ensureMpRecorderListeners(
  recorder: ReturnType<typeof uni.getRecorderManager>,
) {
  if (mpRecorderBound) return
  mpRecorderBound = true

  if (typeof recorder.onFrameRecorded === 'function') {
    recorder.onFrameRecorded((frame) => {
      if (!mpRecordingActive) return
      const buf = frame?.frameBuffer
      if (!buf || buf.byteLength < 4) return
      const pcm = new Int16Array(buf)
      let sum = 0
      const step = Math.max(1, Math.floor(pcm.length / 256))
      let n = 0
      for (let i = 0; i < pcm.length; i += step) {
        const s = pcm[i] / 32768
        sum += s * s
        n += 1
      }
      const rms = n > 0 ? Math.sqrt(sum / n) : 0
      mpVoiceLevel.value = Math.max(0, Math.min(1, (rms - 0.016) / 0.2))
    })
  }

  recorder.onStop((res) => {
    if (!mpRecordingActive) return
    mpRecordingActive = false
    activeStopper = null
    if (mpCancelledFlag) {
      collapseWave200ms('', true)
      return
    }
    collapseWave200ms('', false, async () => {
      if (!res?.tempFilePath) {
        voiceState.value = 'idle'
        return
      }
      voiceState.value = 'transcribing'
      try {
        const transcribed = await luminaApi.transcribeVoice(res.tempFilePath, 'voice.mp3')
        voiceState.value = 'idle'
        leaveVoiceTextEditable(transcribed.text, false)
      } catch (err) {
        voiceState.value = 'idle'
        voiceHint.value = true
        uni.showToast({
          title: err instanceof Error ? err.message : '语音转写失败',
          icon: 'none',
        })
      }
    })
  })

  recorder.onError(() => {
    if (!mpRecordingActive) return
    mpRecordingActive = false
    isPressing = false
    clearVoiceTimer()
    activeStopper = null
    voiceCancelling.value = false
    voiceState.value = 'idle'
    voiceHint.value = true
    uni.showToast({ title: '录音未启动，请检查麦克风权限', icon: 'none' })
  })
}

interface EditableDraft extends ParsedTaskDraft {
  uid: string
  checked: boolean
}
const drafts = ref<EditableDraft[]>([])

watch(
  () => ui.captureOpen,
  (open) => {
    if (open) {
      selectedQuadrant.value = ui.captureDefaultQuadrant
    }
  },
)

const checkedCount = computed(
  () => drafts.value.filter((item) => item.checked && item.title.trim()).length,
)

function close() {
  stopVoiceResources()
  ui.closeCapture()
}

function cycleQuadrant(item: EditableDraft) {
  const order: Quadrant[] = ['Q1', 'Q2', 'Q3', 'Q4']
  const next = order[(order.indexOf(item.quadrant) + 1) % order.length]
  item.quadrant = next
}

async function submitQuick() {
  if (busy.value) return
  const title = quickTitle.value.trim()
  if (!title) {
    uni.showToast({ title: '先写点什么吧', icon: 'none' })
    return
  }
  busy.value = true
  const idempotencyKey = generateMpIdempotencyKey()
  const payload: CreateTaskPayload = {
    title,
    notes: null,
    firstStep: quickStep.value.trim() || null,
    ...QUADRANT_FLAGS[selectedQuadrant.value],
    plannedDate: todayInShanghai(),
  }
  const queueOffline = () => {
    const uid = auth.user?.id
    if (!uid) return false
    enqueueMpOfflineTask(uid, payload, idempotencyKey)
    quickTitle.value = ''
    quickStep.value = ''
    uni.showToast({ title: '已暂存离线队列，联网自动入格', icon: 'none' })
    close()
    return true
  }

  /* #ifdef H5 */
  if (typeof navigator !== 'undefined' && navigator.onLine === false && queueOffline()) {
    busy.value = false
    return
  }
  /* #endif */

  try {
    await luminaApi.createTask(payload, { idempotencyKey })
    quickTitle.value = ''
    quickStep.value = ''
    uni.showToast({ title: `已放入 ${selectedQuadrant.value}`, icon: 'none' })
    emit('saved')
    close()
  } catch (err) {
    if (isMpNetworkError(err) && queueOffline()) {
      return
    }
    uni.showToast({ title: err instanceof Error ? err.message : '创建失败', icon: 'none' })
  } finally {
    busy.value = false
  }
}

async function runAiParse() {
  if (busy.value) return
  const text = aiText.value.trim()
  if (!text) {
    uni.showToast({ title: '请先输入想拆解的内容', icon: 'none' })
    return
  }
  busy.value = true
  try {
    const res = await luminaApi.aiCaptureParse(text)
    engineMode.value = res.engineMode
    drafts.value = res.items.map((item, idx) => ({
      ...item,
      uid: `mp-${Date.now()}-${idx}`,
      checked: true,
    }))
  } catch (err) {
    uni.showToast({ title: err instanceof Error ? err.message : 'AI 拆解失败', icon: 'none' })
  } finally {
    busy.value = false
  }
}

async function confirmBatch() {
  if (savingBatch.value) return
  const picked = drafts.value.filter((item) => item.checked && item.title.trim())
  if (picked.length === 0) {
    uni.showToast({ title: '请至少勾选一项任务', icon: 'none' })
    return
  }
  savingBatch.value = true
  try {
    const payloads: CreateTaskPayload[] = picked.map((item) => ({
      title: item.title.trim(),
      notes: null,
      firstStep: item.firstStep.trim() || null,
      ...QUADRANT_FLAGS[item.quadrant],
      plannedDate: item.plannedDate,
      estimateMinutes: item.estimateMinutes,
      subtasks: item.subtasks.map((sub, idx) => ({
        id: `mp-sub-${Date.now()}-${idx}`,
        title: sub,
        done: false,
        order: idx,
      })),
      tags: item.tags,
    }))
    await luminaApi.batchCreateTasks(payloads)
    aiText.value = ''
    drafts.value = []
    uni.showToast({ title: `已入格 ${payloads.length} 项任务`, icon: 'none' })
    emit('saved')
    close()
  } catch (err) {
    uni.showToast({ title: err instanceof Error ? err.message : '批量入格失败', icon: 'none' })
  } finally {
    savingBatch.value = false
  }
}
</script>

<style scoped lang="scss">
.capture-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.mode-switch {
  display: inline-flex;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  gap: 4px;
}

.mode-switch__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 14px;
  border-radius: var(--radius-pill);
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
  cursor: pointer;
}

.mode-switch__item.is-on {
  background: var(--brand);
  color: var(--brand-ink);
}

.mode-switch__item--ai.is-on {
  background: var(--ai-accent);
  color: var(--ai-ink);
}

.sheet-close {
  width: 34px;
  height: 34px;
  border-radius: 999px;
  background: var(--bg-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.quick-form,
.ai-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sheet-textarea {
  width: 100%;
  height: 88px;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  background: var(--input-bg);
  border: 1px solid var(--border-input);
  color: var(--text-primary);
  font-size: 15px;
  line-height: 1.5;
}

.sheet-textarea--tall {
  height: 108px;
}

.sheet-input {
  width: 100%;
  height: 46px;
  padding: 0 14px;
  border-radius: var(--radius-md);
  background: var(--input-bg);
  border: 1px solid var(--border-input);
  color: var(--text-primary);
  font-size: 13.5px;
}

.quad-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.quad-option {
  padding: 10px 12px;
  border-radius: var(--radius-md);
  border: 1.5px solid var(--border-hair);
  background: var(--bg-subtle);
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.quad-option__code {
  font-size: 12px;
  font-weight: 700;
}

.quad-option__title {
  font-size: 13px;
  color: var(--text-primary);
  font-weight: 500;
}

.quad-option--Q1.is-selected {
  background: var(--q1-bg);
  border-color: var(--q1);
  .quad-option__code { color: var(--q1); }
}
.quad-option--Q2.is-selected {
  background: var(--q2-bg);
  border-color: var(--q2);
  .quad-option__code { color: var(--q2); }
}
.quad-option--Q3.is-selected {
  background: var(--q3-bg);
  border-color: var(--q3);
  .quad-option__code { color: var(--q3); }
}
.quad-option--Q4.is-selected {
  background: var(--q4-bg);
  border-color: var(--q4);
  .quad-option__code { color: var(--q4); }
}

.ai-tip {
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
  font-size: 12.5px;
  color: var(--text-secondary);
}

.draft-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 4px;
}

.draft-section__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.draft-section__title {
  font-size: 13px;
  font-weight: 700;
  color: var(--ai-accent);
}

.draft-section__sub {
  font-size: 11.5px;
  color: var(--text-muted);
}

.draft-card {
  padding: 12px;
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  border: 1px solid var(--border-hair);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.draft-card.is-off {
  opacity: 0.45;
}

.draft-card__top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.draft-check {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  border: 1.5px solid var(--border-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
}

.draft-check.is-on {
  background: var(--brand);
  border-color: var(--brand);
}

.draft-title-input {
  flex: 1;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.draft-rationale {
  font-size: 12px;
  color: var(--text-secondary);
}

.draft-step-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 8px;
  background: var(--bg-card);
}

.draft-step-arrow {
  color: var(--brand);
  font-size: 11px;
}

.draft-step-input {
  flex: 1;
  font-size: 12.5px;
  color: var(--text-secondary);
}

.draft-meta {
  display: flex;
  gap: 10px;
  font-size: 11.5px;
  color: var(--text-muted);
}

.q-badge {
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
  cursor: pointer;
}
.q-badge--Q1 { background: var(--q1-bg); color: var(--q1); }
.q-badge--Q2 { background: var(--q2-bg); color: var(--q2); }
.q-badge--Q3 { background: var(--q3-bg); color: var(--q3); }
.q-badge--Q4 { background: var(--q4-bg); color: var(--q4); }

.full-btn {
  width: 100%;
  min-height: 44px;
}

.voice-bar {
  display: flex;
  align-items: center;
  gap: 10px;
}

.voice-hold-btn {
  flex: 1;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 12px;
  background: var(--bg-subtle);
  border: 1.5px solid var(--border-input);
  color: var(--text-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: none;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease, transform 120ms ease, color 140ms ease;
}

.voice-hold-label {
  pointer-events: none;
}

.voice-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--ai-accent);
  pointer-events: none;
}

.voice-hold-btn.is-listening {
  background: var(--ai-surface);
  border-color: var(--ai-accent);
  color: var(--ai-accent);
  transform: scale(0.985);
}

.voice-hold-btn.is-cancelling {
  background: var(--danger-soft);
  border-color: var(--danger-border);
  color: var(--danger);
  transform: scale(0.985);
}

.voice-hold-btn.is-cancelling .voice-dot {
  background: var(--danger);
}

.voice-hold-btn.is-busy {
  opacity: 0.6;
}

.voice-sample {
  font-size: 12px;
  font-weight: 600;
  color: var(--ai-accent);
  flex-shrink: 0;
}
</style>
