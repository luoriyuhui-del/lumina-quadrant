import type { Quadrant } from '../api/types'

export type FocusKind = 'warmup' | 'focus'
export type FocusPhase = 'idle' | 'running' | 'paused' | 'ask'

export interface FocusClock {
  /** running 时的截止时间戳；暂停 / 未开始时为 null */
  endAt: number | null
  /** 展示用秒数；paused / idle / ask 时以此为准 */
  remaining: number
  total: number
  kind: FocusKind
  phase: FocusPhase
}

export interface FocusSession {
  taskId: number
  quadrant: Quadrant
  clock: FocusClock
  /** 最后一次写入时间，用于丢弃过期的陈旧会话 */
  savedAt: number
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
