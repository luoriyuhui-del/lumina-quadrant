import type { DailyReview, WeeklyReview } from '@/api/types'

function clean(text: string | null | undefined): string {
  const trimmed = text?.trim()
  return trimmed ? trimmed : '（暂无记录）'
}

function pct(rate: number | null): string {
  if (rate === null || Number.isNaN(rate)) return '—'
  return `${Math.round(rate * 100)}%`
}

export function buildDailyReviewMd(
  review: DailyReview,
  restDay = false,
): string {
  const s = review.statistics
  return [
    '---',
    `date: ${review.date}`,
    'type: lumina-daily-review',
    `planned: ${s.plannedCount}`,
    `completed: ${s.completedCount}`,
    `completion_rate: ${pct(s.completionRate)}`,
    `focus_minutes: ${s.focusMinutes ?? 0}`,
    `rest_day: ${restDay}`,
    'tags:',
    '  - LuminaQuadrant',
    '  - 每日复盘',
    ...(restDay ? ['  - 休整日'] : []),
    '---',
    '',
    `# ${review.date} 每日复盘${restDay ? ' 🌿 休整日' : ''}`,
    '',
    '## 今日概览',
    `- **完成推进**：${s.completedCount} / ${s.plannedCount}（${pct(s.completionRate)}）`,
    `- **沉浸专注**：${s.focusMinutes ?? 0} 分钟`,
    `- **当前逾期**：${s.overdueCount} 项`,
    '',
    '## 做得好',
    clean(review.wentWell),
    '',
    '## 问题或阻碍',
    clean(review.obstacles),
    '',
    '## 明日改进',
    clean(review.tomorrowImprovement),
    '',
  ].join('\n')
}

export function buildWeeklyReviewMd(weekly: WeeklyReview): string {
  const s = weekly.statistics
  const q = s.quadrantBreakdown
  return [
    '---',
    `week_start: ${weekly.weekStart}`,
    `week_end: ${weekly.weekEnd}`,
    'type: lumina-weekly-review',
    `planned: ${s.plannedCount}`,
    `completed: ${s.completedCount}`,
    `completion_rate: ${pct(s.completionRate)}`,
    `focus_minutes: ${s.totalFocusMinutes}`,
    `reviewed_days: ${s.reviewedDays}`,
    'tags:',
    '  - LuminaQuadrant',
    '  - 每周复盘',
    '---',
    '',
    `# ${weekly.weekStart} ~ ${weekly.weekEnd} 每周复盘`,
    '',
    '## 本周概览',
    `- **完成推进**：${s.completedCount} / ${s.plannedCount}（${pct(s.completionRate)}）`,
    `- **累计专注**：${s.totalFocusMinutes} 分钟`,
    `- **已写日复盘**：${s.reviewedDays} 天`,
    `- **四象限分布**：Q1 ${q.Q1 ?? 0} · Q2 ${q.Q2 ?? 0} · Q3 ${q.Q3 ?? 0} · Q4 ${q.Q4 ?? 0}`,
    '',
    '## 本周亮点',
    clean(weekly.highlights),
    '',
    '## 主要阻塞与消耗',
    clean(weekly.blockers),
    '',
    '## 下周核心聚焦',
    clean(weekly.nextWeekFocus),
    '',
  ].join('\n')
}

export function downloadMdInH5(filename: string, content: string): boolean {
  /* #ifdef H5 */
  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  }
  /* #endif */
  return false
}
