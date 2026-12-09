import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { Quadrant, TrendDay } from '../api/types'
import { useAsyncData } from '@/hooks/useAsyncData'
import { formatDate, formatRate } from '@/lib/dates'
import { PageHeader } from '../components/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncState'
import { Button } from '../components/Button'
import { ContributionHeatmap } from '../components/ContributionHeatmap'
import { FlowWindowCard } from '../components/FlowWindowCard'
import { HorizontalScrollStrip } from '../components/HorizontalScrollStrip'

const ALLOWED_WINDOWS = [7, 30, 90] as const

const QUADRANT_META: { id: Quadrant; label: string }[] = [
  { id: 'Q1', label: 'Q1 重要且紧急' },
  { id: 'Q2', label: 'Q2 重要不紧急' },
  { id: 'Q3', label: 'Q3 不重要但紧急' },
  { id: 'Q4', label: 'Q4 不重要不紧急' },
]

export function TrendsPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const rawDays = Number(params.get('days'))
  const days = rawDays === 30 || rawDays === 90 ? rawDays : 7
  const loader = useCallback(
    (signal: AbortSignal) => api.trends(days, signal),
    [days],
  )
  const { data, error, loading, reload } = useAsyncData(loader, {
    cacheKey: `trends:${days}`,
  })
  const heatLoader = useCallback(
    (signal: AbortSignal) => api.heatmap(365, signal),
    [],
  )
  const heat = useAsyncData(heatLoader, { cacheKey: 'heatmap:365' })

  const totalCompleted =
    data?.items.reduce((sum, item) => sum + item.completedCount, 0) ?? 0
  const totalPlanned =
    data?.items.reduce((sum, item) => sum + item.plannedCount, 0) ?? 0
  const reviewCount = data?.items.filter((item) => item.reviewed).length ?? 0
  const totalFocus =
    data?.totalFocusMinutes ??
    data?.items.reduce((sum, item) => sum + (item.focusMinutes ?? 0), 0) ??
    0
  const hasActivity =
    totalCompleted > 0 || totalPlanned > 0 || totalFocus > 0 || reviewCount > 0
  const breakdown = data?.quadrantBreakdown ?? { Q1: 0, Q2: 0, Q3: 0, Q4: 0 }
  const maxQuadrant = Math.max(1, ...Object.values(breakdown))
  const topQuadrant = QUADRANT_META.reduce((best, current) =>
    (breakdown[current.id] ?? 0) > (breakdown[best.id] ?? 0) ? current : best,
  )

  return (
    <>
      <PageHeader
        title="回看趋势，不只追赶今天。"
        description="完成按实际日期记录，比率无法计算时保留为空。"
        action={
          <div className="segmented" aria-label="趋势范围">
            {ALLOWED_WINDOWS.map((value) => (
              <Button
                key={value}
                variant={days === value ? 'primary' : 'secondary'}
                aria-pressed={days === value}
                onClick={() =>
                  setParams(value === 7 ? {} : { days: String(value) })
                }
              >
                近 {value} 天
              </Button>
            ))}
          </div>
        }
      />
      {loading && <LoadingState label="正在汇总趋势" />}
      {error && <ErrorState message={error} retry={reload} />}
      {data && (
        <>
          <div className="trend-summary" role="status">
            <p>
              {formatDate(data.startDate)}至{formatDate(data.endDate)}，共完成{' '}
              {totalCompleted} 项任务，累计专注 {totalFocus} 分钟，写下{' '}
              {reviewCount} 份复盘。
            </p>
          </div>

          <HorizontalScrollStrip
            label="核心效能指标"
            className="trend-kpi-strip"
          >
            <article className="trend-kpi">
              <span className="trend-kpi__label">近 {days} 天完成</span>
              <strong className="trend-kpi__value num">
                {totalCompleted} 项
              </strong>
              <span className="trend-kpi__sub">按真实完成日期统计</span>
            </article>
            <article className="trend-kpi">
              <span className="trend-kpi__label">累计沉浸专注</span>
              <strong className="trend-kpi__value num">
                {totalFocus} 分钟
              </strong>
              <span className="trend-kpi__sub">
                约 {(totalFocus / 60).toFixed(1)} 小时深度推进
              </span>
            </article>
            <article className="trend-kpi">
              <span className="trend-kpi__label">已沉淀复盘</span>
              <strong className="trend-kpi__value num">
                {reviewCount} 份
              </strong>
              <span className="trend-kpi__sub">覆盖 {days} 天周期</span>
            </article>
            <article className="trend-kpi">
              <span className="trend-kpi__label">主力产出象限</span>
              <strong className="trend-kpi__value">
                {topQuadrant.id}
              </strong>
              <span className="trend-kpi__sub">
                {topQuadrant.label.slice(3)} · {breakdown[topQuadrant.id] ?? 0}{' '}
                项
              </span>
            </article>
          </HorizontalScrollStrip>

          <section className="chart-section" aria-labelledby="heatmap-title">
            <h2 id="heatmap-title">过去一年</h2>
            {heat.loading && <LoadingState label="正在整理一年的记录" />}
            {heat.error && (
              <p className="form-error" role="alert">
                {heat.error}
              </p>
            )}
            {heat.data && (
              <ContributionHeatmap
                items={heat.data.items}
                endDate={heat.data.endDate}
              />
            )}
          </section>

          <FlowWindowCard profile={data.flowProfile} />

          {!hasActivity ? (
            <EmptyState
              title={`近 ${days} 天还没有完成、专注或复盘记录`}
              detail="去「今日」挑一件小事启动 2 分钟专注，完成记录与曲线会在这里自然累积。"
              action={
                <Button variant="primary" onClick={() => navigate('/today')}>
                  前往今日开始第一件事
                </Button>
              }
            />
          ) : (
            <>
              <section className="chart-section" aria-labelledby="quadrant-dist-title">
                <h2 id="quadrant-dist-title">四象限完成分布（近 {days} 天）</h2>
                <div className="quadrant-breakdown">
                  {QUADRANT_META.map((item) => {
                    const count = breakdown[item.id] ?? 0
                    const pct = count === 0 ? 0 : Math.round((count / maxQuadrant) * 100)
                    return (
                      <div key={item.id} className="quadrant-bar">
                        <span className="quadrant-bar__label">{item.label}</span>
                        <div
                          className="quadrant-bar__track"
                          role="progressbar"
                          aria-label={item.label}
                          aria-valuenow={count}
                          aria-valuemin={0}
                          aria-valuemax={maxQuadrant}
                        >
                          <div
                            className={`quadrant-bar__fill quadrant-bar__fill--${item.id}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="quadrant-bar__value">{count} 项</span>
                      </div>
                    )
                  })}
                </div>
              </section>

              <section
                className="chart-section"
                aria-labelledby="completed-chart-title"
              >
                <h2 id="completed-chart-title">每日完成数</h2>
                <TrendChart
                  items={data.items}
                  label="每日完成数"
                  value={(item) => item.completedCount}
                  format={(value) => `${value} 项`}
                />
              </section>
              <section className="chart-section" aria-labelledby="rate-chart-title">
                <h2 id="rate-chart-title">计划完成率</h2>
                <TrendChart
                  items={data.items}
                  label="计划完成率"
                  value={(item) => item.completionRate}
                  format={formatRate}
                  percentage
                />
              </section>
              <section
                className="trend-table-section"
                aria-labelledby="trend-data-title"
              >
                <h2 id="trend-data-title">每日数据</h2>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>日期</th>
                        <th>计划</th>
                        <th>完成</th>
                        <th>完成率</th>
                        <th>重要完成占比</th>
                        <th>专注（分）</th>
                        <th>复盘</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((item) => (
                        <tr key={item.date}>
                          <th scope="row">{item.date}</th>
                          <td className="num" data-label="计划">
                            {item.plannedCount}
                          </td>
                          <td className="num" data-label="完成">
                            {item.completedCount}
                          </td>
                          <td className="num" data-label="完成率">
                            {formatRate(item.completionRate)}
                          </td>
                          <td className="num" data-label="重要完成占比">
                            {formatRate(item.importantCompletionRatio)}
                          </td>
                          <td className="num" data-label="专注（分）">
                            {item.focusMinutes ?? 0}
                          </td>
                          <td data-label="复盘">
                            {item.reviewed ? '已复盘' : '未复盘'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      )}
    </>
  )
}

function buildTicks(max: number, percentage: boolean): { value: number; label: string }[] {
  if (percentage) {
    return [
      { value: 0, label: '0%' },
      { value: 0.5, label: '50%' },
      { value: 1, label: '100%' },
    ]
  }
  const rawValues =
    max <= 1 ? [0, 1] : max === 2 ? [0, 1, 2] : [0, Math.round(max / 2), max]
  const unique = Array.from(new Set(rawValues))
  return unique.map((val) => ({ value: val, label: String(val) }))
}

function TrendChart({
  items,
  label,
  value,
  format,
  percentage = false,
}: {
  items: TrendDay[]
  label: string
  value: (item: TrendDay) => number | null
  format: (value: number | null) => string
  percentage?: boolean
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(720)
  const height = 220
  const left = 48
  const top = 16
  const bottom = 44
  const plotHeight = height - top - bottom
  const plotWidth = width - left - 16
  const values = items.map(value)
  const max = percentage ? 1 : Math.max(1, ...values.map((item) => item ?? 0))
  const x = (index: number) =>
    left +
    (items.length === 1
      ? plotWidth / 2
      : (index / (items.length - 1)) * plotWidth)
  const y = (item: number) => top + plotHeight - (item / max) * plotHeight
  const segments: [number, number][][] = []
  values.forEach((item, index) => {
    if (item === null) return
    const point: [number, number] = [x(index), y(item)]
    if (index > 0 && values[index - 1] !== null)
      segments[segments.length - 1]?.push(point)
    else segments.push([point])
  })
  const ticks = buildTicks(max, percentage)
  const titleId = `chart-${label}`

  useEffect(() => {
    if (!containerRef.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(280, Math.round(entry.contentRect.width)))
    })
    observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="chart-frame" ref={containerRef}>
      <svg
        className="trend-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={titleId}
      >
        <title id={titleId}>{label}</title>
        {ticks.map((tick) => (
          <g key={tick.value}>
            <line
              className="chart-grid"
              x1={left}
              x2={width - 16}
              y1={y(tick.value)}
              y2={y(tick.value)}
            />
            <text
              className="chart-label"
              x={left - 8}
              y={y(tick.value) + 4}
              textAnchor="end"
            >
              {tick.label}
            </text>
          </g>
        ))}
        {segments
          .filter((segment) => segment.length > 1)
          .map((segment, index) => (
            <polyline
              key={index}
              className="chart-line"
              points={segment.map((point) => point.join(',')).join(' ')}
            />
          ))}
        {values.map(
          (item, index) =>
            item !== null && (
              <g
                key={items[index].date}
                tabIndex={0}
                className="chart-point"
                aria-label={`${items[index].date}，${format(item)}`}
              >
                <circle cx={x(index)} cy={y(item)} r={5}>
                  <title>
                    {items[index].date}，{format(item)}
                  </title>
                </circle>
              </g>
            ),
        )}
        {[0, Math.floor((items.length - 1) / 2), items.length - 1]
          .filter((val, index, all) => all.indexOf(val) === index)
          .map((index) => (
            <text
              key={index}
              className="chart-label"
              x={x(index)}
              y={height - 12}
              textAnchor={
                index === 0
                  ? 'start'
                  : index === items.length - 1
                    ? 'end'
                    : 'middle'
              }
            >
              {items[index].date.slice(5)}
            </text>
          ))}
      </svg>
    </div>
  )
}
