import { useEffect, useRef, useState } from 'react'
import { Check, Eye } from '@phosphor-icons/react'
import styles from './EyeCareNotice.module.css'

const EYE_CARE_SECONDS = 20

/**
 * 20-20-20 护眼微提醒条：
 * 每段专注完成后温和提醒眺望 6 米外 20 秒放松眼压，
 * 采用绝对截止时间反算防冻结，可随时跳过、不阻塞其他按钮。
 */
export function EyeCareNotice({ sessionKey }: { sessionKey: string }) {
  const [dismissed, setDismissed] = useState(false)
  const [remaining, setRemaining] = useState(EYE_CARE_SECONDS)
  const endAtRef = useRef<number>(0)

  useEffect(() => {
    endAtRef.current = Date.now() + EYE_CARE_SECONDS * 1000
    const sync = () => {
      const left = Math.max(
        0,
        Math.ceil((endAtRef.current - Date.now()) / 1000),
      )
      setRemaining(left)
    }
    const timer = window.setInterval(sync, 250)
    const onVisible = () => {
      if (document.visibilityState === 'visible') sync()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [sessionKey])

  if (dismissed) return null

  const done = remaining <= 0
  const pct = Math.min(
    100,
    Math.round(((EYE_CARE_SECONDS - remaining) / EYE_CARE_SECONDS) * 100),
  )

  return (
    <div
      className={`${styles['eyecare-notice']}${done ? ` ${styles['is-done']}` : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className={styles['eyecare-notice__head']}>
        <span className={styles['eyecare-notice__badge']}>
          {done ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Eye size={14} aria-hidden="true" />
          )}
          <strong>{done ? '护眼远眺已完成' : '20-20-20 护眼时刻'}</strong>
        </span>
        <button
          type="button"
          className={styles['eyecare-notice__skip']}
          onClick={() => setDismissed(true)}
        >
          {done ? '收起' : '我已放松'}
        </button>
      </div>
      <p className={styles['eyecare-notice__text']}>
        {done
          ? '双目已放松，喝口温水再决定下一步吧。'
          : `抬头眺望 6 米外远方 ${remaining} 秒，轻轻眨眨眼缓解眼压。`}
      </p>
      {!done && (
        <div className={styles['eyecare-notice__track']} aria-hidden="true">
          <div
            className={styles['eyecare-notice__fill']}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  )
}
