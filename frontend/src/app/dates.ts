export function todayInShanghai() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function formatDate(date: string | null) {
  if (!date) return '未安排'
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  }).format(new Date(`${date}T00:00:00+08:00`))
}

export function formatShortDate(date: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
  }).format(new Date(`${date}T00:00:00+08:00`))
}

export function shiftDate(date: string, amount: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + amount)
  return value.toISOString().slice(0, 10)
}

/** 将任意日期归齐到所在 ISO 自然周的周一。 */
export function weekStartOf(date: string) {
  const value = new Date(`${date}T00:00:00Z`)
  const day = value.getUTCDay()
  const diff = day === 0 ? -6 : 1 - day
  value.setUTCDate(value.getUTCDate() + diff)
  return value.toISOString().slice(0, 10)
}

export function formatRate(value: number | null) {
  return value === null ? '暂无' : `${Math.round(value * 100)}%`
}
