import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import {
  Microphone,
  PaperPlaneTilt,
  PencilSimple,
  Sparkle,
  StopCircle,
} from '@phosphor-icons/react'
import {
  api,
  ApiError,
  generateIdempotencyKey,
  isNetworkError,
} from '../api/client'
import { useOptionalAuth } from '@/contexts/auth'
import { todayInShanghai } from '@/lib/dates'
import { enqueueOfflineTask } from '@/services/offlineOutbox'
import { normalizeTaskTitle, validateTaskTitle } from '@/lib/taskValidation'
import { toast } from '@/stores/toast'
import {
  detectVoiceSupport,
  requestMicrophoneStream,
  SAMPLE_VOICE_TRANSCRIPT,
  startAudioRecorderWithStream,
  startWebSpeechSession,
  stopMediaStream,
  type AudioRecorderSession,
  type WebSpeechSession,
} from '@/services/voiceCapture'
import type { CaptureParseResponse, Quadrant, Task } from '../api/types'
import { Button } from './Button'
import { AiCapturePreview } from './AiCapturePreview'
import { VoiceWaveformPanel } from './VoiceWaveformPanel'

const quadrants: {
  id: Quadrant
  label: string
  important: boolean
  urgent: boolean
}[] = [
  { id: 'Q1', label: '重要且紧急', important: true, urgent: true },
  { id: 'Q2', label: '重要不紧急', important: true, urgent: false },
  { id: 'Q3', label: '不重要但紧急', important: false, urgent: true },
  { id: 'Q4', label: '不重要不紧急', important: false, urgent: false },
]

export function CaptureBar({
  defaultQuadrant = 'Q2',
  onCreated,
  inputRef,
}: {
  defaultQuadrant?: Quadrant
  onCreated: (task?: Task) => void
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  const auth = useOptionalAuth()
  const [title, setTitle] = useState('')
  const [quadrant, setQuadrant] = useState<Quadrant>(defaultQuadrant)
  const [aiMode, setAiMode] = useState(false)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [preview, setPreview] = useState<CaptureParseResponse | null>(null)
  const [voiceState, setVoiceState] = useState<
    'idle' | 'requesting' | 'listening' | 'collapsing' | 'transcribing'
  >('idle')
  const [voiceSeconds, setVoiceSeconds] = useState(0)
  const [voiceStream, setVoiceStream] = useState<MediaStream | null>(null)
  const [voiceConfirmed, setVoiceConfirmed] = useState('')
  const [voiceInterim, setVoiceInterim] = useState('')
  const [voiceHint, setVoiceHint] = useState<string | null>(null)
  const speechRef = useRef<WebSpeechSession | null>(null)
  const recorderRef = useRef<AudioRecorderSession | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const voiceTimerRef = useRef<number | null>(null)
  const collapseTimerRef = useRef<number | null>(null)
  const baseTitleRef = useRef('')
  const latestVoiceTextRef = useRef('')
  const localInputRef = useRef<HTMLInputElement | null>(null)
  const activeInputRef = inputRef ?? localInputRef

  const target = quadrants.find((item) => item.id === quadrant) ?? quadrants[1]

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current !== null) {
        window.clearInterval(voiceTimerRef.current)
      }
      if (collapseTimerRef.current !== null) {
        window.clearTimeout(collapseTimerRef.current)
      }
      speechRef.current?.abort()
      recorderRef.current?.cancel()
      stopMediaStream(streamRef.current)
    }
  }, [])

  // Web 桌面端录音态支持按 Esc 快速停止并 200ms 收回留字
  useEffect(() => {
    if (voiceState !== 'listening') return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        void stopVoiceCapture()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  function stopVoiceTimer() {
    if (voiceTimerRef.current !== null) {
      window.clearInterval(voiceTimerRef.current)
      voiceTimerRef.current = null
    }
  }

  function startVoiceTimer() {
    stopVoiceTimer()
    setVoiceSeconds(0)
    voiceTimerRef.current = window.setInterval(() => {
      setVoiceSeconds((sec) => sec + 1)
    }, 1000)
  }

  function releaseStream() {
    stopMediaStream(streamRef.current)
    streamRef.current = null
    setVoiceStream(null)
  }

  function mergeVoiceIntoTitle(spoken: string): string {
    const clean = spoken.trim()
    const base = baseTitleRef.current.trim()
    if (!clean) return base
    if (!base) return clean
    return `${base} ${clean}`
  }

  function leaveTranscriptEditable(spoken: string) {
    const merged = mergeVoiceIntoTitle(spoken)
    if (merged) {
      setTitle(merged)
      setNotice('语音已填入，可自由编辑后再入格或 AI 拆解')
      window.setTimeout(() => setNotice(null), 2600)
    }
    setVoiceConfirmed('')
    setVoiceInterim('')
    latestVoiceTextRef.current = ''
    window.requestAnimationFrame(() => {
      const el = activeInputRef.current
      if (el) {
        el.focus()
        const len = el.value.length
        el.setSelectionRange?.(len, len)
      }
    })
  }

  /** 点停止后竖条 200ms 平滑收回，最终文字留在输入框可编辑 */
  function collapseWaveAndKeepText(spoken: string, nextAfterCollapse?: () => void) {
    stopVoiceTimer()
    releaseStream()
    setVoiceState('collapsing')
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current)
    }
    collapseTimerRef.current = window.setTimeout(() => {
      collapseTimerRef.current = null
      if (nextAfterCollapse) {
        nextAfterCollapse()
      } else {
        setVoiceState('idle')
        leaveTranscriptEditable(spoken)
      }
    }, 200)
  }

  async function runAiParse(value: string) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const parsed = await api.aiCaptureParse(value)
      setPreview(parsed)
      toast.ai(
        'AI 拆解完成',
        `已识别 ${parsed.items.length} 条任务建议，请确认后入格`,
      )
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : 'AI 拆解失败，请重试。',
      )
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function transcribeBlobAndKeepEditable(
    recorded: { blob: Blob; filename: string } | null,
  ) {
    if (!recorded) {
      setVoiceState('idle')
      return
    }
    setVoiceState('transcribing')
    setError(null)
    try {
      const res = await api.transcribeVoice(recorded.blob, recorded.filename)
      setVoiceState('idle')
      leaveTranscriptEditable(res.text)
    } catch (reason) {
      setVoiceState('idle')
      const message =
        reason instanceof ApiError ? reason.message : '语音转写失败，请重试。'
      setError(message)
      setVoiceHint('可点右侧填入示例文本体验')
    }
  }

  async function stopVoiceCapture() {
    if (voiceState !== 'listening') return

    if (speechRef.current) {
      const session = speechRef.current
      speechRef.current = null
      const snapshot = session.getLatestText() || latestVoiceTextRef.current
      session.stop()
      collapseWaveAndKeepText(snapshot)
      return
    }

    if (recorderRef.current) {
      const session = recorderRef.current
      recorderRef.current = null
      const recordedPromise = session.stop()
      collapseWaveAndKeepText('', () => {
        void recordedPromise.then((recorded) =>
          transcribeBlobAndKeepEditable(recorded),
        )
      })
      return
    }

    collapseWaveAndKeepText(latestVoiceTextRef.current)
  }

  async function toggleVoiceCapture() {
    if (
      busyRef.current ||
      voiceState === 'requesting' ||
      voiceState === 'collapsing' ||
      voiceState === 'transcribing'
    ) {
      return
    }

    if (voiceState === 'listening') {
      await stopVoiceCapture()
      return
    }

    setError(null)
    setNotice(null)
    setVoiceHint(null)
    setVoiceConfirmed('')
    setVoiceInterim('')
    latestVoiceTextRef.current = ''
    baseTitleRef.current = title

    const support = detectVoiceSupport()
    if (!support.webSpeech && !support.mediaRecorder) {
      setError('当前浏览器暂不支持语音输入，可使用 Chrome/Edge 或系统输入法听写。')
      setVoiceHint('可填入示例文本')
      return
    }

    // 第一步：先请求麦克风权限，通过后再展开 27 根实时音量波形
    setVoiceState('requesting')
    const perm = await requestMicrophoneStream()
    if (!perm.stream) {
      setVoiceState('idle')
      setError(perm.errorMessage ?? '麦克风权限未开启。')
      setVoiceHint('可填入示例文本')
      return
    }

    streamRef.current = perm.stream
    setVoiceStream(perm.stream)
    setAiMode(true)
    setVoiceState('listening')
    startVoiceTimer()

    // 轨道 1：优先浏览器原生 Web Speech API（实时分离 confirmed / interim 字幕）
    if (support.webSpeech) {
      const session = startWebSpeechSession({
        lang: 'zh-CN',
        onTranscript: ({ confirmed, interim }) => {
          setVoiceConfirmed(confirmed)
          setVoiceInterim(interim)
          const combined = `${confirmed}${interim}`.trim()
          latestVoiceTextRef.current = combined
          setTitle(mergeVoiceIntoTitle(combined))
        },
        onFinal: (finalText) => {
          if (finalText) {
            latestVoiceTextRef.current = finalText
          }
        },
        onError: (_code, message) => {
          speechRef.current = null
          stopVoiceTimer()
          releaseStream()
          setVoiceState('idle')
          setVoiceConfirmed('')
          setVoiceInterim('')
          setError(message)
          setVoiceHint('可填入示例文本')
        },
        onEnd: () => {
          if (speechRef.current) {
            // 浏览器自然结束识别时同样 200ms 收回波形并留字可编辑
            speechRef.current = null
            collapseWaveAndKeepText(latestVoiceTextRef.current)
          }
        },
      })
      if (session) {
        speechRef.current = session
        return
      }
    }

    // 轨道 2：复用已授权 MediaStream 录制音频上传 /api/ai/transcribe
    if (support.mediaRecorder) {
      try {
        const session = startAudioRecorderWithStream(
          perm.stream,
          45,
          (recorded) => {
            if (recorderRef.current) {
              recorderRef.current = null
              collapseWaveAndKeepText('', () => {
                void transcribeBlobAndKeepEditable(recorded)
              })
            }
          },
        )
        recorderRef.current = session
        return
      } catch {
        stopVoiceTimer()
        releaseStream()
        setVoiceState('idle')
        setError('录音初始化失败，请检查浏览器麦克风设置。')
        setVoiceHint('可填入示例文本')
        return
      }
    }

    stopVoiceTimer()
    releaseStream()
    setVoiceState('idle')
  }

  function fillSampleVoice() {
    setError(null)
    setVoiceHint(null)
    setAiMode(true)
    baseTitleRef.current = ''
    leaveTranscriptEditable(SAMPLE_VOICE_TRANSCRIPT)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busyRef.current) return
    const validationError = validateTaskTitle(title, { aiMode })
    if (validationError) {
      setError(validationError)
      activeInputRef.current?.focus()
      return
    }
    const value = normalizeTaskTitle(title)
    if (aiMode) {
      await runAiParse(value)
      return
    }
    busyRef.current = true
    setBusy(true)
    setError(null)
    const idempotencyKey = generateIdempotencyKey()
    const payload = {
      title: value,
      notes: null,
      important: target.important,
      urgent: target.urgent,
      plannedDate: todayInShanghai(),
    }
    const queueOffline = () => {
      const uid = auth?.user?.id
      if (!uid) return false
      enqueueOfflineTask(uid, payload, idempotencyKey)
      setTitle('')
      setNotice('当前离线，已暂存到本地速记队列，联网后自动入格')
      window.setTimeout(() => setNotice(null), 3200)
      toast.info('已暂存离线队列', `${value}（联网自动入格 ${target.id}）`)
      return true
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (queueOffline()) {
        busyRef.current = false
        setBusy(false)
        return
      }
    }

    try {
      const created = await api.createTask(payload, { idempotencyKey })
      setTitle('')
      setNotice(`已放入「${target.label}」`)
      window.setTimeout(() => setNotice(null), 2200)
      toast.success(`已记入 ${target.id}`, created.title)
      onCreated(created)
    } catch (reason) {
      if (isNetworkError(reason) && queueOffline()) {
        return
      }
      setError(
        reason instanceof ApiError ? reason.message : '没能记下来，请重试。',
      )
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  /** 中文 IME 守卫：组合输入期间按回车不触发误提交；Ctrl/⌘+Enter 直接触发 AI 拆解；Esc 失焦退出输入。 */
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      activeInputRef.current?.blur()
      return
    }
    if (event.key !== 'Enter') return
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      event.preventDefault()
      return
    }
    if (event.repeat || busyRef.current) {
      event.preventDefault()
      return
    }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      const validationError = validateTaskTitle(title, { aiMode: true })
      if (validationError) {
        setError(validationError)
        return
      }
      setAiMode(true)
      void runAiParse(normalizeTaskTitle(title))
    }
  }

  return (
    <div className="capture-wrap">
      <form
        className={`capture${aiMode ? ' capture--ai' : ''}`}
        onSubmit={submit}
      >
        <span className="capture__icon" aria-hidden="true">
          {aiMode ? <Sparkle size={15} /> : <PencilSimple size={15} />}
        </span>
        <input
          ref={activeInputRef}
          className="capture__input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            aiMode
              ? '写一段自然语言待办，AI 自动拆解分象限与 2 分钟第一步…'
              : '记一笔，回车即入格…（Ctrl+Enter 直接 AI 拆解）'
          }
          aria-label={aiMode ? 'AI 自然语言拆解输入' : '快速捕捉任务'}
          autoComplete="off"
          maxLength={aiMode ? 1000 : 200}
        />
        {!aiMode && (
          <div className="capture__quads" role="group" aria-label="选择象限">
            {quadrants.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`quad-pick quad-pick--${item.id} has-tooltip ${
                  quadrant === item.id ? 'quad-pick--on' : ''
                }`}
                onClick={() => setQuadrant(item.id)}
                aria-pressed={quadrant === item.id}
                aria-label={`放入 ${item.id} ${item.label}`}
                data-tooltip={`${item.id} ${item.label}`}
                data-tooltip-pos="bottom"
              >
                {item.id}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          className={`capture__voice-btn has-tooltip${
            voiceState === 'listening' ? ' is-listening' : ''
          }`}
          aria-pressed={voiceState === 'listening'}
          aria-label={
            voiceState === 'listening' ? '停止语音输入' : '语音闪念直达四象限'
          }
          disabled={
            voiceState === 'requesting' ||
            voiceState === 'collapsing' ||
            voiceState === 'transcribing' ||
            busy
          }
          onClick={() => void toggleVoiceCapture()}
          data-tooltip={
            voiceState === 'requesting'
              ? '正在请求麦克风权限…'
              : voiceState === 'listening'
                ? '点击停止，文字将保留供编辑'
                : voiceState === 'transcribing'
                  ? '正在转写语音…'
                  : '语音输入 · 支持实时波形与可编辑转写'
          }
          data-tooltip-pos="bottom"
        >
          {voiceState === 'listening' ? (
            <>
              <StopCircle size={14} weight="fill" aria-hidden="true" />
              <span className="capture__voice-time num">
                0:{String(voiceSeconds).padStart(2, '0')}
              </span>
            </>
          ) : (
            <Microphone size={14} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className={`capture__mode-toggle has-tooltip${aiMode ? ' is-active' : ''}`}
          aria-pressed={aiMode}
          onClick={() => {
            setAiMode((current) => !current)
            setError(null)
          }}
          data-tooltip="切换 AI 自动拆解分象限模式"
          data-tooltip-pos="bottom"
        >
          <Sparkle size={13} aria-hidden="true" />
          AI 拆解
        </button>
        <span className="capture__hint" aria-hidden="true">
          <kbd>N</kbd> 速记
        </span>
        <Button
          type="submit"
          variant="primary"
          className="capture__submit has-tooltip"
          data-tooltip={aiMode ? '执行 AI 智能拆解' : '回车直接入格（Ctrl+Enter AI 拆解）'}
          data-tooltip-pos="bottom"
          data-tooltip-align="end"
          loading={busy}
        >
          {aiMode ? (
            <Sparkle size={13} aria-hidden="true" />
          ) : (
            <PaperPlaneTilt size={13} aria-hidden="true" />
          )}
          {aiMode ? '拆解' : '记下'}
        </Button>
        {(error ||
          notice ||
          voiceState === 'requesting' ||
          voiceState === 'transcribing') && (
          <div
            className={
              error
                ? 'capture__status capture__status--error'
                : 'capture__status'
            }
            role={error ? 'alert' : 'status'}
          >
            <span>
              {voiceState === 'requesting'
                ? '正在请求麦克风权限…'
                : voiceState === 'transcribing'
                  ? '正在转写语音，完成后可自由编辑…'
                  : (error ?? notice)}
            </span>
            {voiceHint && (
              <button
                type="button"
                className="capture__voice-sample"
                onClick={fillSampleVoice}
              >
                填入示例文本
              </button>
            )}
          </div>
        )}
      </form>

      {(voiceState === 'listening' || voiceState === 'collapsing') && (
        <VoiceWaveformPanel
          stream={voiceStream}
          collapsing={voiceState === 'collapsing'}
          seconds={voiceSeconds}
          confirmedText={voiceConfirmed}
          interimText={voiceInterim}
          onStop={() => void stopVoiceCapture()}
        />
      )}

      {preview && (
        <AiCapturePreview
          result={preview}
          onClose={() => setPreview(null)}
          onConfirmed={(count, futureCount) => {
            setPreview(null)
            setTitle('')
            const summary =
              futureCount > 0
                ? `已批量放入 ${count} 项（其中 ${futureCount} 项为未来排期，可在「筛选 → 清除筛选」中查看全部）`
                : `已批量放入 ${count} 项任务`
            setNotice(summary)
            window.setTimeout(() => setNotice(null), 4500)
            toast.ai('已写入四象限', summary)
            onCreated()
          }}
        />
      )}
    </div>
  )
}
