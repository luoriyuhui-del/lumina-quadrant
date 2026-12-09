import type { Review, Task, WeeklyReview } from '../api/types'

function cleanText(text: string | null | undefined, fallback = '（暂无记录）'): string {
  const trimmed = text?.trim()
  return trimmed ? trimmed : fallback
}

function pctText(rate: number | null): string {
  if (rate === null || Number.isNaN(rate)) return '—'
  return `${Math.round(rate * 100)}%`
}

/** 生成带标准 YAML Frontmatter 的 Obsidian 每日复盘 Markdown */
export function buildDailyReviewMarkdown(
  review: Review,
  options?: { restDay?: boolean; restNote?: string | null },
): string {
  const stats = review.statistics
  const restDay = Boolean(options?.restDay)
  const lines = [
    '---',
    `date: ${review.date}`,
    'type: lumina-daily-review',
    `planned: ${stats.plannedCount}`,
    `completed: ${stats.completedCount}`,
    `completion_rate: ${pctText(stats.completionRate)}`,
    `focus_minutes: ${stats.focusMinutes ?? 0}`,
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
    `- **完成推进**：${stats.completedCount} / ${stats.plannedCount}（完成率 ${pctText(stats.completionRate)}）`,
    `- **重要完成**：${stats.importantCompletedCount} 项`,
    `- **沉浸专注**：${stats.focusMinutes ?? 0} 分钟`,
    `- **当前逾期**：${stats.overdueCount} 项`,
    ...(restDay
      ? [
          `- **休整状态**：今日主动休整充电${options?.restNote ? `（${options.restNote}）` : ''}`,
        ]
      : []),
    '',
    '## 做得好',
    cleanText(review.wentWell),
    '',
    '## 问题或阻碍',
    cleanText(review.obstacles),
    '',
    '## 明日改进',
    cleanText(review.tomorrowImprovement),
    '',
  ]
  return lines.join('\n')
}

/** 生成带标准 YAML Frontmatter 的 Obsidian 每周复盘 Markdown */
export function buildWeeklyReviewMarkdown(weekly: WeeklyReview): string {
  const stats = weekly.statistics
  const q = stats.quadrantBreakdown
  const lines = [
    '---',
    `week_start: ${weekly.weekStart}`,
    `week_end: ${weekly.weekEnd}`,
    'type: lumina-weekly-review',
    `planned: ${stats.plannedCount}`,
    `completed: ${stats.completedCount}`,
    `completion_rate: ${pctText(stats.completionRate)}`,
    `focus_minutes: ${stats.totalFocusMinutes}`,
    `reviewed_days: ${stats.reviewedDays}`,
    'tags:',
    '  - LuminaQuadrant',
    '  - 每周复盘',
    '---',
    '',
    `# ${weekly.weekStart} ~ ${weekly.weekEnd} 每周复盘`,
    '',
    '## 本周概览',
    `- **完成推进**：${stats.completedCount} / ${stats.plannedCount}（完成率 ${pctText(stats.completionRate)}）`,
    `- **累计专注**：${stats.totalFocusMinutes} 分钟`,
    `- **已写日复盘**：${stats.reviewedDays} 天`,
    `- **四象限分布**：Q1 ${q.Q1 ?? 0} · Q2 ${q.Q2 ?? 0} · Q3 ${q.Q3 ?? 0} · Q4 ${q.Q4 ?? 0}`,
    '',
    '## 本周亮点',
    cleanText(weekly.highlights),
    '',
    '## 主要阻塞与消耗',
    cleanText(weekly.blockers),
    '',
    '## 下周核心聚焦',
    cleanText(weekly.nextWeekFocus),
    '',
  ]
  return lines.join('\n')
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

function formatIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, '')
}

function nextIsoDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + 1))
  return dt.toISOString().slice(0, 10)
}

function formatIcsStamp(date = new Date()): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

/** 生成标准 RFC 5545 日历 .ics 文本（兼容 Apple Calendar / Google Calendar / Outlook） */
export function buildTasksIcs(tasks: Task[], stampDate = new Date()): string {
  const stamp = formatIcsStamp(stampDate)
  const scheduled = tasks.filter(
    (task) =>
      Boolean(task.plannedDate) &&
      task.status !== 'CANCELLED' &&
      task.status !== 'COMPLETED',
  )

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lumina Quadrant//Task Schedule//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Lumina Quadrant 待办计划',
    'X-WR-TIMEZONE:Asia/Shanghai',
  ]

  for (const task of scheduled) {
    const startDate = task.plannedDate!
    const endDate = nextIsoDate(startDate)
    const descParts: string[] = []
    if (task.firstStep) descParts.push(`第一步：${task.firstStep}`)
    if (task.estimateMinutes) descParts.push(`预计投入：${task.estimateMinutes} 分钟`)
    if (task.notes) descParts.push(`备注：${task.notes}`)
    if (task.tags.length > 0) descParts.push(`标签：${task.tags.join(' / ')}`)

    lines.push(
      'BEGIN:VEVENT',
      `UID:lumina-task-${task.id}@lumina-quadrant`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${formatIcsDate(startDate)}`,
      `DTEND;VALUE=DATE:${formatIcsDate(endDate)}`,
      `SUMMARY:${escapeIcsText(`[${task.quadrant}] ${task.title}`)}`,
      ...(descParts.length > 0
        ? [`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`]
        : []),
      `CATEGORIES:${task.quadrant}`,
      'END:VEVENT',
    )
  }

  lines.push('END:VCALENDAR', '')
  return lines.join('\r\n')
}

export type DownloadResult =
  | { ok: true; filename: string }
  | { ok: false; reason: string }

export function downloadTextFile(
  filename: string,
  content: string,
  mime = 'text/markdown;charset=utf-8',
): DownloadResult {
  try {
    if (!filename.trim()) {
      return { ok: false, reason: '文件名无效' }
    }
    if (!content) {
      return { ok: false, reason: '导出内容为空' }
    }
    if (
      typeof Blob === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return { ok: false, reason: '当前浏览器不支持文件下载' }
    }
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    return { ok: true, filename }
  } catch (reason) {
    return {
      ok: false,
      reason:
        reason instanceof Error ? reason.message : '浏览器阻止了文件下载，请重试',
    }
  }
}
