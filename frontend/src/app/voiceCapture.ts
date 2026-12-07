/**
 * 浏览器双轨语音捕获 + Web Audio 实时音量分析引擎（零依赖）：
 * 1) 先通过 getUserMedia 请求麦克风权限，拿到 MediaStream 后挂载 AnalyserNode 驱动实时波形；
 * 2) 轨道 1：Web Speech API（SpeechRecognition / webkitSpeechRecognition）实时流式输出
 *    分离的 confirmed（已确认）与 interim（未确认略淡）双色字幕；
 * 3) 轨道 2：MediaRecorder 复用同一 MediaStream 录制音频交由后端 /api/ai/transcribe 转写；
 * 4) 停止时彻底释放所有音轨与 AudioContext，杜绝红点常亮。
 */

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  0: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionErrorEventLike {
  error: string
}

interface SpeechRecognitionInstanceLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

export interface VoiceSupport {
  webSpeech: boolean
  mediaRecorder: boolean
  getUserMedia: boolean
}

export function detectVoiceSupport(): VoiceSupport {
  const webSpeech = Boolean(getSpeechRecognitionCtor())
  const getUserMedia =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  const mediaRecorder =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    getUserMedia
  return { webSpeech, mediaRecorder, getUserMedia }
}

/** 波形包络：中间略高，向两侧柔和收敛（高斯钟形曲线） */
export function buildWaveEnvelope(barCount: number): number[] {
  const out: number[] = []
  for (let i = 0; i < barCount; i += 1) {
    const x = (i + 0.5) / barCount
    const dist = (x - 0.5) / 0.31
    out.push(0.32 + 0.68 * Math.exp(-(dist * dist)))
  }
  return out
}

/** 每帧 0.25 指数平滑系数（60fps 等价归一化，防止高刷屏漂移或跳动） */
export const WAVE_SMOOTHING_FACTOR = 0.25

export function smoothWaveBars(
  current: number[],
  targets: number[],
  dtMs = 16.67,
  factor = WAVE_SMOOTHING_FACTOR,
): number[] {
  const clampedDt = Math.max(4, Math.min(50, dtMs))
  const alpha = 1 - Math.pow(1 - factor, clampedDt / 16.67)
  return current.map((prev, i) => {
    const target = targets[i] ?? 0
    const next = prev + (target - prev) * alpha
    return next < 0.004 && target === 0 ? 0 : next
  })
}

export interface MicPermissionResult {
  stream: MediaStream | null
  denied: boolean
  errorMessage?: string
}

/** 先向浏览器请求麦克风权限；通过后返回 MediaStream 用于驱动实时音量波形与兜底录音 */
export async function requestMicrophoneStream(): Promise<MicPermissionResult> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return {
      stream: null,
      denied: false,
      errorMessage: '当前环境不支持麦克风采集，请使用现代浏览器或系统输入法听写。',
    }
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
    return { stream, denied: false }
  } catch (reason) {
    const name =
      reason instanceof DOMException || reason instanceof Error
        ? reason.name
        : ''
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return {
        stream: null,
        denied: true,
        errorMessage: '麦克风权限未开启，请在浏览器地址栏允许访问后重试。',
      }
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return {
        stream: null,
        denied: true,
        errorMessage: '未检测到可用麦克风设备，请检查音频输入设置。',
      }
    }
    return {
      stream: null,
      denied: true,
      errorMessage: '无法开启麦克风，请检查浏览器或系统权限设置。',
    }
  }
}

export function stopMediaStream(stream: MediaStream | null | undefined) {
  if (!stream) return
  stream.getTracks().forEach((track) => {
    try {
      track.stop()
    } catch {
      // ignore stop errors
    }
  })
}

export interface AudioMeterHandle {
  /** 返回每根竖条 [0, 1] 的目标高度以及当前是否处于静音态 */
  sample: () => { targets: number[]; isSilent: boolean }
  close: () => void
}

/** 基于 Web Audio API 的真实麦克风频谱与音量采样器 */
export function createAudioMeter(
  stream: MediaStream,
  barCount: number,
): AudioMeterHandle | null {
  if (typeof window === 'undefined') return null
  const AudioCtx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  if (!AudioCtx) return null

  try {
    const ctx = new AudioCtx()
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 256
    analyser.smoothingTimeConstant = 0.5
    source.connect(analyser)

    const timeData = new Uint8Array(analyser.fftSize)
    const freqData = new Uint8Array(analyser.frequencyBinCount)
    const envelope = buildWaveEnvelope(barCount)

    return {
      sample: () => {
        analyser.getByteTimeDomainData(timeData)
        analyser.getByteFrequencyData(freqData)

        let sumSquares = 0
        for (let i = 0; i < timeData.length; i += 1) {
          const centered = (timeData[i] - 128) / 128
          sumSquares += centered * centered
        }
        const rms = Math.sqrt(sumSquares / timeData.length)
        // 噪底门限：安静环境直接归零，让竖条安静地趴成一条线
        const noiseFloor = 0.016
        const level = Math.max(0, Math.min(1, (rms - noiseFloor) / 0.19))
        const isSilent = level < 0.03

        if (isSilent) {
          return {
            targets: new Array<number>(barCount).fill(0),
            isSilent: true,
          }
        }

        // 将低中高频对称映射到左右竖条（中间偏低中频人声主能量，两侧柔和过渡）
        const half = Math.ceil(barCount / 2)
        const usableBins = Math.min(freqData.length, 48)
        const targets = new Array<number>(barCount)

        for (let i = 0; i < barCount; i += 1) {
          const distFromCenter = Math.abs(i - (barCount - 1) / 2) / half
          const binIdx = Math.min(
            usableBins - 1,
            Math.max(1, Math.floor(distFromCenter * (usableBins - 2)) + 1),
          )
          const freqEnergy = (freqData[binIdx] ?? 0) / 255
          const combined = Math.min(
            1,
            (level * 0.68 + freqEnergy * 0.45) * envelope[i] * 1.18,
          )
          targets[i] = Math.max(0.06, combined)
        }

        return { targets, isSilent: false }
      },
      close: () => {
        try {
          source.disconnect()
        } catch {
          // ignore
        }
        void ctx.close().catch(() => {})
      },
    }
  } catch {
    return null
  }
}

export interface SpeechTranscriptUpdate {
  confirmed: string
  interim: string
}

export interface WebSpeechSession {
  stop: () => void
  abort: () => void
  getLatestText: () => string
}

export function startWebSpeechSession(options: {
  lang?: string
  onTranscript: (update: SpeechTranscriptUpdate) => void
  onFinal: (text: string) => void
  onError: (code: string, message: string) => void
  onEnd: () => void
}): WebSpeechSession | null {
  const Ctor = getSpeechRecognitionCtor()
  if (!Ctor) return null

  const recognition = new Ctor()
  recognition.lang = options.lang ?? 'zh-CN'
  recognition.continuous = true
  recognition.interimResults = true
  recognition.maxAlternatives = 1

  let confirmedText = ''
  let interimText = ''
  let finished = false

  const emitFinalOnce = () => {
    if (finished) return
    finished = true
    const clean = `${confirmedText}${interimText}`.trim()
    options.onFinal(clean)
    options.onEnd()
  }

  recognition.onresult = (event) => {
    let confirmed = ''
    let interim = ''
    for (let i = 0; i < event.results.length; i += 1) {
      const res = event.results[i]
      const piece = res?.[0]?.transcript ?? ''
      if (res?.isFinal) {
        confirmed += piece
      } else {
        interim += piece
      }
    }
    confirmedText = confirmed
    interimText = interim
    options.onTranscript({ confirmed, interim })
  }

  recognition.onerror = (event) => {
    const code = event.error || 'unknown'
    if (code === 'aborted') {
      finished = true
      options.onEnd()
      return
    }
    if (code === 'no-speech') {
      // 静音等待时不直接报错中断，交由波形提示「请说话」
      return
    }
    const messageMap: Record<string, string> = {
      'not-allowed': '麦克风权限未开启，请在浏览器地址栏允许麦克风访问。',
      'service-not-allowed': '当前浏览器禁止了语音识别服务。',
      'audio-capture': '未检测到可用麦克风设备。',
      network: '浏览器原生语音服务连接受限（可检查网络或配置云端 STT）。',
    }
    finished = true
    options.onError(code, messageMap[code] ?? '语音识别遇到问题，请重试。')
    options.onEnd()
  }

  recognition.onend = () => {
    emitFinalOnce()
  }

  try {
    recognition.start()
  } catch {
    options.onError('start-failed', '无法启动浏览器语音识别，请重试。')
    options.onEnd()
    return null
  }

  return {
    stop: () => {
      try {
        recognition.stop()
      } catch {
        emitFinalOnce()
      }
    },
    abort: () => {
      finished = true
      try {
        recognition.abort()
      } catch {
        // ignore abort error
      }
    },
    getLatestText: () => `${confirmedText}${interimText}`.trim(),
  }
}

export interface AudioRecorderSession {
  stop: () => Promise<{ blob: Blob; filename: string } | null>
  cancel: () => void
}

/** 复用已授权的 MediaStream 进行录音，避免重复弹窗请求权限 */
export function startAudioRecorderWithStream(
  stream: MediaStream,
  maxSeconds = 45,
  onAutoStop?: (result: { blob: Blob; filename: string } | null) => void,
): AudioRecorderSession {
  const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : ''

  const recorder = preferredMime
    ? new MediaRecorder(stream, { mimeType: preferredMime })
    : new MediaRecorder(stream)
  const chunks: Blob[] = []
  let cancelled = false
  let stopped = false

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data)
    }
  }

  let resolveStop:
    | ((value: { blob: Blob; filename: string } | null) => void)
    | null = null
  const stopPromise = new Promise<{ blob: Blob; filename: string } | null>(
    (resolve) => {
      resolveStop = resolve
    },
  )

  const autoTimer = window.setTimeout(() => {
    if (!stopped && recorder.state === 'recording') {
      recorder.stop()
    }
  }, maxSeconds * 1000)

  recorder.onstop = () => {
    stopped = true
    window.clearTimeout(autoTimer)
    if (cancelled || chunks.length === 0) {
      resolveStop?.(null)
      onAutoStop?.(null)
      return
    }
    const mime = recorder.mimeType || preferredMime || 'audio/webm'
    const ext = mime.includes('mp4') ? 'm4a' : 'webm'
    const result = {
      blob: new Blob(chunks, { type: mime }),
      filename: `voice.${ext}`,
    }
    resolveStop?.(result)
    onAutoStop?.(result)
  }

  recorder.start(250)

  return {
    stop: () => {
      if (stopped) return stopPromise
      if (recorder.state === 'recording') {
        recorder.stop()
      } else {
        resolveStop?.(null)
      }
      return stopPromise
    },
    cancel: () => {
      cancelled = true
      window.clearTimeout(autoTimer)
      if (recorder.state === 'recording') {
        recorder.stop()
      } else {
        resolveStop?.(null)
      }
    },
  }
}

export const SAMPLE_VOICE_TRANSCRIPT =
  '今晚前要把项目评审 PPT 发出去；这周抽空练两次背；顺便下班去取一下快递'
