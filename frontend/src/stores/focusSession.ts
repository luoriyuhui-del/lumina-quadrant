import type { Quadrant } from '../api/types'

export type FocusKind = 'warmup' | 'focus'
export type FocusPhase = 'idle' | 'running' | 'paused' | 'ask'
export type FocusClockMode = 'countdown' | 'countup'

export interface FocusClock {
  /** running 时的截止时间戳（countdown 模式）；暂停 / 未开始 / countup 时为 null */
  endAt: number | null
  /** 展示用秒数；countdown 表示剩余秒数，countup 表示已进行秒数 */
  remaining: number
  total: number
  kind: FocusKind
  phase: FocusPhase
  /** countdown：按目标时长倒计时；countup：按任务已有 startedAt 续接正计时 */
  mode?: FocusClockMode
  /** countup 模式下的有效开始时间戳（暂停恢复时重算偏移） */
  startedAtMs?: number | null
}

export interface FocusSession {
  taskId: number
  quadrant: Quadrant
  clock: FocusClock
  /** 最后一次写入时间，用于丢弃过期的陈旧会话 */
  savedAt: number
  /** 用户主动点击「回到看板」收起浮层时为 true：保留计时进度但不再自动弹出全屏层 */
  minimized?: boolean
}

const KEY = 'lumina.focus'
const MAX_AGE = 6 * 60 * 60 * 1000

/**
 * 把「正在专注的这件事」写进 sessionStorage。
 * 目的不是炫技：手机切到别的 App 时整个页面可能被系统回收，
 * 回来时是重新加载的，内存里的计时状态会全部消失。
 */
export function saveFocus(session: FocusSession | null) {
  try {
    if (session) {
      window.sessionStorage.setItem(KEY, JSON.stringify(session))
    } else {
      window.sessionStorage.removeItem(KEY)
    }
  } catch {
    // 隐私模式下 sessionStorage 可能不可写，忽略即可，不影响计时
  }
}

export function readFocus(): FocusSession | null {
  try {
    const raw = window.sessionStorage.getItem(KEY)
    if (!raw) return null
    const session = JSON.parse(raw) as FocusSession
    if (!session || typeof session.taskId !== 'number' || !session.clock) {
      saveFocus(null)
      return null
    }
    if (Date.now() - session.savedAt > MAX_AGE) {
      saveFocus(null)
      return null
    }
    return session
  } catch {
    return null
  }
}

export function clearFocus() {
  saveFocus(null)
}

export function clearFocusForTask(taskId: number) {
  const current = readFocus()
  if (current && current.taskId === taskId) {
    saveFocus(null)
  }
}

export function setFocusMinimized(minimized: boolean) {
  const current = readFocus()
  if (!current) return
  saveFocus({
    ...current,
    minimized,
    savedAt: Date.now(),
  })
}

const MIN_RECORD_SECONDS = 30
const LONG_FOCUS_SECONDS = 45 * 60
const MAX_COUNTUP_RECORD_SECONDS = 4 * 60 * 60

export interface SettledFocusRecord {
  taskId: number
  mode: 'warmup' | 'focus' | 'long'
  plannedSeconds: number
  actualSeconds: number
}

/**
 * 看板/今日页直接停止或完成任务时，消费并结算该任务已启动的专注会话。
 * 仅当存在同任务且实际专注满 30 秒的会话时返回可上报记录，倒计时模式自动以 plannedSeconds 封顶防忘停表污染。
 */
export function consumeFocusSessionForTask(
  taskId: number,
): SettledFocusRecord | null {
  const current = readFocus()
  if (!current || current.taskId !== taskId) return null
  saveFocus(null)

  const { clock } = current
  if (clock.phase === 'idle') return null

  let actualSeconds: number
  if (clock.mode === 'countup') {
    const rawElapsed =
      clock.phase === 'running' && clock.startedAtMs
        ? Math.max(0, Math.floor((Date.now() - clock.startedAtMs) / 1000))
        : Math.max(0, clock.remaining)
    actualSeconds = Math.min(rawElapsed, MAX_COUNTUP_RECORD_SECONDS)
  } else {
    const liveRemaining =
      clock.phase === 'ask'
        ? 0
        : clock.phase === 'running' && clock.endAt
          ? Math.max(0, Math.ceil((clock.endAt - Date.now()) / 1000))
          : Math.max(0, clock.remaining)
    actualSeconds = Math.min(
      clock.total,
      Math.max(0, clock.total - liveRemaining),
    )
  }

  if (actualSeconds < MIN_RECORD_SECONDS) return null

  const mode =
    clock.kind === 'warmup'
      ? 'warmup'
      : clock.total >= LONG_FOCUS_SECONDS
        ? 'long'
        : 'focus'
  const plannedSeconds =
    clock.mode === 'countup' ? Math.max(actualSeconds, 1) : clock.total

  return {
    taskId,
    mode,
    plannedSeconds,
    actualSeconds,
  }
}
