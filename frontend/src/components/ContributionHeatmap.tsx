import { useEffect, useRef, useState } from 'react'
import type { HeatmapDay } from '../api/types'

const DAY_MS = 86_400_000
/** 格子边长按容器宽度算：保持正方形，最小 11、最大 18，都不够就横向滚动。 */
const MIN_CELL = 11
const MAX_CELL = 22
const CELL_GAP = 3
const LABEL_WIDTH = 24

/** 1970-01-01 是周四，用它把「第几天」折算成星期几（0 = 周日）。 */
const dayNumber = (dateKey: string) =>
  Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / DAY_MS)

const dateOf = (day: number) =>
  new Date(day * DAY_MS).toISOString().slice(0, 10)

const levelOf = (count: number) => (count >= 4 ? 4 : count)

function shortDate(dateKey: string) {
  return `${Number(dateKey.slice(5, 7))} 月 ${Number(dateKey.slice(8, 10))} 日`
}

export function ContributionHeatmap({
  items,
  endDate,
}: {
  items: Pick<HeatmapDay, 'date' | 'completedCount' | 'reviewed' | 'restDay'>[]
  endDate: string
}) {
  const byDate = new Map(items.map((item) => [item.date, item]))
  const end = dayNumber(endDate)
  const start = end - 364
  const gridStart = start - ((start + 4) % 7)
  const weeks = Math.ceil((end - gridStart + 1) / 7)
  const [cell, setCell] = useState(MIN_CELL + 2)
  const [hovered, setHovered] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    node.scrollLeft = node.scrollWidth
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      const fit = (entry.contentRect.width - LABEL_WIDTH) / weeks - CELL_GAP
      setCell(Math.min(MAX_CELL, Math.max(MIN_CELL, fit)))
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [weeks])

  const months: { column: number; label: string }[] = []
  let lastMonth = ''
  let lastColumn = -9
  for (let week = 0; week < weeks; week += 1) {
    const first = dateOf(gridStart + week * 7)
    const month = first.slice(0, 7)
    if (month !== lastMonth && week - lastColumn >= 2) {
      months.push({ column: week, label: `${Number(month.slice(5, 7))} 月` })
      lastColumn = week
    }
    lastMonth = month
  }

  const cells: {
    date: string
    count: number
    reviewed: boolean
    restDay: boolean
    level: number
    column: number
    row: number
  }[] = []
  for (let week = 0; week < weeks; week += 1) {
    for (let row = 0; row < 7; row += 1) {
      const day = gridStart + week * 7 + row
      if (day > end) continue
      const date = dateOf(day)
      const entry = byDate.get(date)
      const count = entry?.completedCount ?? 0
      cells.push({
        date,
        count,
        reviewed: entry?.reviewed ?? false,
        restDay: entry?.restDay ?? false,
        level: levelOf(count),
        column: week,
        row,
      })
    }
  }

  const total = cells.reduce((sum, cell) => sum + cell.count, 0)
  const activeDays = cells.filter((cell) => cell.count > 0).length
  const best = cells.reduce(
    (top, cell) => (cell.count > top.count ? cell : top),
    cells[0] ?? { date: endDate, count: 0 },
  )

  return (
    <figure className="heatmap">
      <figcaption className="heatmap__caption">
        <span>
          过去一年完成 <b>{total}</b> 项 · 有动静的日子 <b>{activeDays}</b> 天
        </span>
        {total > 0 && (
          <span className="heatmap__best">
            最勤的一天：{shortDate(best.date)}（{best.count} 项）
          </span>
        )}
      </figcaption>

      <div className="heatmap__scroll" ref={scrollRef}>
        <div
          className="heatmap__grid"
          role="img"
          aria-label={`过去一年的完成情况：共完成 ${total} 项，覆盖 ${activeDays} 天`}
          style={{
            gridTemplateColumns: `${LABEL_WIDTH}px repeat(${weeks}, ${cell}px)`,
            gridTemplateRows: `16px repeat(7, ${cell}px)`,
          }}
        >
          {['一', '三', '五'].map((label, index) => (
            <span
              key={label}
              className="heatmap__weekday"
              style={{ gridColumn: 1, gridRow: 3 + index * 2 }}
              aria-hidden="true"
            >
              {label}
            </span>
          ))}

          {months.map((month) => (
            <span
              key={`${month.column}-${month.label}`}
              className="heatmap__month"
              style={{ gridColumn: 2 + month.column, gridRow: 1 }}
              aria-hidden="true"
            >
              {month.label}
            </span>
          ))}

          {cells.map((cell) => {
            const label = `${cell.date}：${cell.restDay ? '休整日 · ' : ''}完成 ${cell.count} 项${cell.reviewed ? ' · 已复盘' : ''}`
            return (
              <span
                key={cell.date}
                className={`heatmap__cell ${cell.restDay ? 'heatmap__cell--rest' : `heatmap__cell--l${cell.level}`}${cell.date === endDate ? ' heatmap__cell--today' : ''}`}
                style={{ gridColumn: 2 + cell.column, gridRow: 2 + cell.row }}
                onMouseEnter={() => setHovered(label)}
                onMouseLeave={() => setHovered(null)}
                aria-hidden="true"
              />
            )
          })}
        </div>
      </div>

      <div className="heatmap__legend" aria-hidden="true">
        <span className="heatmap__hover-readout">
          {hovered ?? '悬停方块查看当日记录'}
        </span>
        <span className="heatmap__rest-key">
          <i
            className="heatmap__cell heatmap__cell--rest"
            style={{ width: cell - 2, height: cell - 2 }}
          />
          休整日
        </span>
        <span>少</span>
        {[0, 1, 2, 3, 4].map((level) => (
          <i
            key={level}
            className={`heatmap__cell heatmap__cell--l${level}`}
            style={{ width: cell - 2, height: cell - 2 }}
          />
        ))}
        <span>多</span>
      </div>
    </figure>
  )
}
