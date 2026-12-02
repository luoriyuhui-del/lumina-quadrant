import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { TrendDay } from '../api/types'
import { useAsyncData } from '../app/useAsyncData'
import { formatDate, formatRate } from '../app/dates'
import { PageHeader } from '../components/PageHeader'
import { ErrorState, LoadingState } from '../components/AsyncState'
import { Button } from '../components/Button'
import { ContributionHeatmap } from '../components/ContributionHeatmap'

export function TrendsPage() {
  const [params, setParams] = useSearchParams()
  const days = params.get('days') === '30' ? 30 : 7
  const loader = useCallback(() => api.trends(days), [days])
  const { data, error, loading, reload } = useAsyncData(loader)
  const heatLoader = useCallback(() => api.trends(365), [])
  const heat = useAsyncData(heatLoader)
  const totalCompleted =
    data?.items.reduce((sum, item) => sum + item.completedCount, 0) ?? 0
  const reviewCount = data?.items.filter((item) => item.reviewed).length ?? 0

  return (
    <>
      <PageHeader
        title="回看趋势，不只追赶今天。"
        description="完成按实际日期记录，比率无法计算时保留为空。"
        action={
          <div className="segmented" aria-label="趋势范围">
            {[7, 30].map((value) => (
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
              {totalCompleted} 项任务，写下 {reviewCount} 份复盘。
            </p>
          </div>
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
  )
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
  const ticks = [0, 0.5, 1]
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
          <g key={tick}>
            <line
              className="chart-grid"
              x1={left}
              x2={width - 16}
              y1={y(max * tick)}
              y2={y(max * tick)}
            />
            <text
              className="chart-label"
              x={left - 8}
              y={y(max * tick) + 4}
              textAnchor="end"
            >
              {percentage ? `${tick * 100}%` : Math.round(max * tick)}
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
          .filter((value, index, all) => all.indexOf(value) === index)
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
