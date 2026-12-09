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
