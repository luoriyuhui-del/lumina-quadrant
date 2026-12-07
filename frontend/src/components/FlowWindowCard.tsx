import { Sparkle } from '@phosphor-icons/react'
import type { FlowWindowProfile } from '../api/types'

export function FlowWindowCard({
  profile,
}: {
  profile: FlowWindowProfile | null | undefined
}) {
  if (!profile) return null

  const maxScore = Math.max(1, ...profile.slots.map((slot) => slot.score))
  const unlockPct = Math.min(
    100,
    Math.round((profile.sampleCount / Math.max(1, profile.requiredSamples)) * 100),
  )

  return (
    <section
      className="chart-section"
      aria-labelledby="flow-window-title"
    >
      <h2 id="flow-window-title">个人黄金心流窗口</h2>
      <div className="flow-window-panel">
        <div className="flow-window__head">
          <p className="flow-window__insight">{profile.insight}</p>
          {profile.unlocked && profile.bestWindowLabel && (
            <span className="flow-window__pill">
              <Sparkle size={13} aria-hidden="true" />
              {profile.bestWindowLabel}
            </span>
          )}
        </div>

        {!profile.unlocked ? (
          <div className="flow-window__locked">
            <div className="flow-window__progress-head">
              <span>采集进度</span>
              <span className="num">
                {profile.sampleCount} / {profile.requiredSamples}
              </span>
            </div>
            <div
              className="flow-window__progress-track"
              role="progressbar"
              aria-label="黄金心流画像解锁进度"
              aria-valuenow={profile.sampleCount}
              aria-valuemin={0}
              aria-valuemax={profile.requiredSamples}
            >
              <div
                className="flow-window__progress-fill"
                style={{ width: `${unlockPct}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flow-window__grid">
            {profile.slots.map((slot) => {
              const isBest = slot.key === profile.bestWindowKey
              const pct =
                slot.score === 0
                  ? 0
                  : Math.max(8, Math.round((slot.score / maxScore) * 100))
              return (
                <article
                  key={slot.key}
                  className={`flow-slot${isBest ? ' is-best' : ''}`}
                >
                  <div className="flow-slot__top">
                    <span className="flow-slot__label">
                      {slot.label}
                      {isBest && <em className="flow-slot__tag">黄金档</em>}
                    </span>
                    <span className="flow-slot__range num">
                      {slot.rangeLabel}
                    </span>
                  </div>
                  <div
                    className="flow-slot__track"
                    role="progressbar"
                    aria-label={`${slot.label} 心流得分`}
                    aria-valuenow={slot.score}
                    aria-valuemin={0}
                    aria-valuemax={maxScore}
                  >
                    <div
                      className="flow-slot__fill"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flow-slot__meta num">
                    <span>完成 {slot.completedCount} 项</span>
                    <span>专注 {slot.focusMinutes} 分钟</span>
                    {slot.q2CompletedCount > 0 && (
                      <span>Q2 {slot.q2CompletedCount} 项</span>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
