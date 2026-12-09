import { useEffect, useState } from 'react'
import { ClockCountdown } from '@phosphor-icons/react'
import type { TaskStatus } from '../api/types'
import styles from './TaskElapsedBadge.module.css'

interface TaskElapsedBadgeProps {
  status: TaskStatus
  startedAt: string | null
  completedAt: string | null
  mode?: 'live' | 'summary'
}

function formatElapsedLive(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function formatElapsedSummary(totalSeconds: number): string {
  const safe = Math.max(1, Math.floor(totalSeconds))
  if (safe < 60) return `${safe} 秒`
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  if (hours > 0) {
    return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`
  }
  return seconds > 0 && minutes < 10 ? `${minutes} 分 ${seconds} 秒` : `${minutes} 分钟`
}

function clockStartLabel(startedAt: string): string {
  const parsed = new Date(startedAt)
  if (Number.isNaN(parsed.getTime())) return '推进计时中'
  const hh = String(parsed.getHours()).padStart(2, '0')
  const mm = String(parsed.getMinutes()).padStart(2, '0')
  return `始于 ${hh}:${mm} · 实时推进计时`
}

function secondsSince(startedAt: string | null): number {
  if (!startedAt) return 0
  const ms = Date.parse(startedAt)
  if (Number.isNaN(ms)) return 0
  return Math.max(0, Math.floor((Date.now() - ms) / 1000))
}

/**
 * 任务行内正计时器（不进全屏专注也能直观看见投入）：
 * - 进行中：基于后端持久化的 startedAt 实时反算，最小化/刷新零漂移；
 * - 已完成：定格展示从开始到完成的实际历时勋章。
 */
export function TaskElapsedBadge({
  status,
  startedAt,
  completedAt,
  mode = 'live',
}: TaskElapsedBadgeProps) {
  const isLive = mode === 'live' && status === 'IN_PROGRESS' && Boolean(startedAt)
  const [elapsedSeconds, setElapsedSeconds] = useState(() =>
    isLive ? secondsSince(startedAt) : 0,
  )

  useEffect(() => {
    if (!isLive || !startedAt) return
    const sync = () => setElapsedSeconds(secondsSince(startedAt))
    sync()
    const timer = window.setInterval(sync, 1000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') sync()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', sync)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', sync)
    }
  }, [isLive, startedAt])

  if (isLive && startedAt) {
    return (
      <span
        className={`${styles['task-elapsed']} ${styles['task-elapsed--live']} has-tooltip`}
        role="timer"
        aria-live="off"
        aria-label={`已推进 ${formatElapsedLive(elapsedSeconds)}`}
        data-tooltip={clockStartLabel(startedAt)}
      >
        <span className={styles['task-elapsed__dot']} aria-hidden="true" />
        <ClockCountdown size={13} aria-hidden="true" />
        <span className={`${styles['task-elapsed__time']} num`}>
          {formatElapsedLive(elapsedSeconds)}
        </span>
      </span>
    )
  }

  if (
    mode === 'summary' &&
    status === 'COMPLETED' &&
    startedAt &&
    completedAt
  ) {
    const startMs = Date.parse(startedAt)
    const endMs = Date.parse(completedAt)
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
      const durationSec = Math.floor((endMs - startMs) / 1000)
      if (durationSec >= 1) {
        return (
          <span
            className={`${styles['task-elapsed']} ${styles['task-elapsed--summary']}`}
            aria-label={`本次推进历时 ${formatElapsedSummary(durationSec)}`}
          >
            <ClockCountdown size={12} aria-hidden="true" />
            <span>历时 {formatElapsedSummary(durationSec)}</span>
          </span>
        )
      }
    }
  }

  return null
}
