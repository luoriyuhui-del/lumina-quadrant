import type { Quadrant } from '@/api/types'

export function todayInShanghai(): string {
  const now = new Date()
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000
  const shanghai = new Date(utcMs + 8 * 3_600_000)
  const y = shanghai.getFullYear()
  const m = String(shanghai.getMonth() + 1).padStart(2, '0')
  const d = String(shanghai.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function shiftDate(date: string, deltaDays: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return dt.toISOString().slice(0, 10)
}

export function weekStartOf(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const day = dt.getUTCDay()
  const diff = day === 0 ? -6 : 1 - day
  dt.setUTCDate(dt.getUTCDate() + diff)
  return dt.toISOString().slice(0, 10)
}

export function formatCnDate(date: string | null): string {
  if (!date) return '未安排'
  const [, m, d] = date.split('-').map(Number)
  const [y] = date.split('-').map(Number)
  const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  const w = weekdayNames[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${m}月${d}日 ${w}`
}

export function formatShortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number)
  return `${m}/${d}`
}

export function formatRate(rate: number | null): string {
  return rate === null ? '暂无' : `${Math.round(rate * 100)}%`
}

export const QUADRANT_FLAGS: Record<Quadrant, { important: boolean; urgent: boolean }> = {
  Q1: { important: true, urgent: true },
  Q2: { important: true, urgent: false },
  Q3: { important: false, urgent: true },
  Q4: { important: false, urgent: false },
}

export const QUADRANT_META: {
  id: Quadrant
  title: string
  short: string
  hint: string
}[] = [
  { id: 'Q1', title: '重要且紧急', short: '马上做', hint: '截止与救火' },
  { id: 'Q2', title: '重要不紧急', short: '排期做', hint: '成长与护城河' },
  { id: 'Q3', title: '不重要紧急', short: '快处理', hint: '琐事与干扰' },
  { id: 'Q4', title: '不重要不紧急', short: '做减法', hint: '可暂缓或删减' },
]

export function stuckDaysOf(createdAt: string): number {
  const ms = Date.now() - new Date(createdAt).getTime()
  return Math.max(0, Math.floor(ms / 86_400_000))
}
