import { useEffect, useRef, useState } from 'react'
import { StopCircle } from '@phosphor-icons/react'
import {
  createAudioMeter,
  smoothWaveBars,
  WAVE_SMOOTHING_FACTOR,
  type AudioMeterHandle,
} from '@/services/voiceCapture'

const BAR_COUNT = 27
const MAX_BAR_HEIGHT = 34
const REST_BAR_HEIGHT = 2

export function VoiceWaveformPanel({
  stream,
  collapsing,
  seconds,
  confirmedText,
  interimText,
  onStop,
}: {
  stream: MediaStream | null
  collapsing: boolean
  seconds: number
  confirmedText: string
  interimText: string
  onStop: () => void
}) {
  const [heights, setHeights] = useState<number[]>(() =>
    new Array<number>(BAR_COUNT).fill(0),
  )
  const [isSilent, setIsSilent] = useState(true)
  const barsRef = useRef<number[]>(new Array<number>(BAR_COUNT).fill(0))
  const collapsingRef = useRef(collapsing)

  useEffect(() => {
    collapsingRef.current = collapsing
  }, [collapsing])

  useEffect(() => {
    let rafId = 0
    let lastTs = performance.now()
    let meter: AudioMeterHandle | null = null

    if (stream) {
      meter = createAudioMeter(stream, BAR_COUNT)
    }

    const tick = (now: number) => {
      const dt = now - lastTs
      lastTs = now

      let targets: number[]
      let silent: boolean
      if (collapsingRef.current || !meter) {
        targets = new Array<number>(BAR_COUNT).fill(0)
        silent = true
      } else {
        const sampled = meter.sample()
        targets = sampled.targets
        silent = sampled.isSilent
      }

      const next = smoothWaveBars(
        barsRef.current,
        targets,
        dt,
        WAVE_SMOOTHING_FACTOR,
      )
      barsRef.current = next
      setHeights(next)
      setIsSilent(silent)

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(rafId)
      meter?.close()
    }
  }, [stream])

  const hasText = Boolean(confirmedText.trim() || interimText.trim())

  return (
    <div
      className={`voice-wave-panel${collapsing ? ' is-collapsing' : ''}${
        isSilent && !collapsing ? ' is-silent' : ''
      }`}
      role="status"
      aria-live="polite"
      aria-label="语音输入波形与实时转写"
    >
      <div className="voice-wave-panel__top">
        <div className="voice-wave-bars" aria-hidden="true">
          <span className="voice-wave-bars__midline" />
          {heights.map((ratio, index) => {
            const px = collapsing
              ? REST_BAR_HEIGHT
              : REST_BAR_HEIGHT + ratio * (MAX_BAR_HEIGHT - REST_BAR_HEIGHT)
            return (
              <span
                key={index}
                className="voice-wave-bar"
                style={{ height: `${px.toFixed(1)}px` }}
              />
            )
          })}
        </div>

        <div className="voice-wave-panel__ctrl">
          <span className="voice-wave-panel__timer num">
            0:{String(seconds).padStart(2, '0')}
          </span>
          <button
            type="button"
            className="voice-wave-stop"
            disabled={collapsing}
            onClick={onStop}
          >
            <StopCircle size={14} weight="fill" aria-hidden="true" />
            停止
          </button>
        </div>
      </div>

      <div className="voice-wave-transcript">
        {hasText ? (
          <p className="voice-transcript__text">
            {confirmedText && (
              <span className="voice-transcript__confirmed">
                {confirmedText}
              </span>
            )}
            {interimText && (
              <span className="voice-transcript__interim">{interimText}</span>
            )}
          </p>
        ) : (
          <p className="voice-transcript__prompt">请说话</p>
        )}
      </div>
    </div>
  )
}
