import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { DailyStatistics, ReviewInput } from '../api/types'
import { useAsyncData } from '../app/useAsyncData'
import {
  formatDate,
  formatRate,
  shiftDate,
  todayInShanghai,
} from '../app/dates'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { ErrorState, LoadingState } from '../components/AsyncState'

const blank: ReviewInput = {
  wentWell: null,
  obstacles: null,
  tomorrowImprovement: null,
}

export function ReviewPage() {
  const [params, setParams] = useSearchParams()
  const date = params.get('date') ?? todayInShanghai()
  const loader = useCallback(() => api.review(date), [date])
  const { data, error, loading, reload, setData } = useAsyncData(loader)
  const [form, setForm] = useState<ReviewInput>(blank)
  const [saved, setSaved] = useState<ReviewInput>(blank)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [loadedVersion, setLoadedVersion] = useState<string | null>(null)
  const dirty = JSON.stringify(form) !== JSON.stringify(saved)
  const dataVersion = data ? `${data.date}-${data.updatedAt}` : null

  if (data && dataVersion !== loadedVersion) {
    const value = {
      wentWell: data.wentWell,
      obstacles: data.obstacles,
      tomorrowImprovement: data.tomorrowImprovement,
    }
    setLoadedVersion(dataVersion)
    setForm(value)
    setSaved(value)
    setMessage(null)
  }

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) =>
      dirty && event.preventDefault()
    const links = (event: MouseEvent) => {
      if (
        dirty &&
        (event.target as Element).closest('a') &&
        !window.confirm('复盘尚未保存，确定离开吗？')
      ) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', links, true)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('click', links, true)
    }
  }, [dirty])

  function changeDate(value: string) {
    if (dirty && !window.confirm('复盘尚未保存，确定切换日期吗？')) return
    setParams(value === todayInShanghai() ? {} : { date: value })
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setSaveError(null)
    setMessage(null)
    try {
      const result = await api.saveReview(date, form)
      const value = {
        wentWell: result.wentWell,
        obstacles: result.obstacles,
        tomorrowImprovement: result.tomorrowImprovement,
      }
      setLoadedVersion(`${result.date}-${result.updatedAt}`)
      setForm(value)
      setSaved(value)
      setData(result)
      setMessage('复盘已保存。')
    } catch (reason) {
      setSaveError(
        reason instanceof Error ? reason.message : '保存失败，请重试。',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        title="写下今天，改进明天。"
        description="每个自然日一份复盘，可以反复补充和修改。"
      />
      <div className="date-navigation">
        <Button
          className="icon-button"
          onClick={() => changeDate(shiftDate(date, -1))}
          aria-label="前一天"
        >
          <CaretLeft size={22} aria-hidden="true" />
        </Button>
        <div className="field">
          <label htmlFor="review-date">复盘日期</label>
          <input
            id="review-date"
            type="date"
            value={date}
            onChange={(event) => changeDate(event.target.value)}
          />
        </div>
        <Button
          className="icon-button"
          onClick={() => changeDate(shiftDate(date, 1))}
          aria-label="后一天"
        >
          <CaretRight size={22} aria-hidden="true" />
        </Button>
      </div>
      {loading && <LoadingState label="正在读取复盘" />}
      {error && <ErrorState message={error} retry={reload} />}
      {data && !loading && (
        <div className="review-layout">
          <form className="review-form" onSubmit={submit}>
            <h2>{formatDate(date)}</h2>
            {saveError && (
              <p className="form-error" role="alert">
                {saveError}
              </p>
            )}
            <ReviewField
              id="went-well"
              label="做得好"
              value={form.wentWell ?? ''}
              onChange={(value) => setForm({ ...form, wentWell: value })}
            />
            <ReviewField
              id="obstacles"
              label="问题或阻碍"
              value={form.obstacles ?? ''}
              onChange={(value) => setForm({ ...form, obstacles: value })}
            />
            <ReviewField
              id="tomorrow"
              label="明日改进"
              value={form.tomorrowImprovement ?? ''}
              onChange={(value) =>
                setForm({ ...form, tomorrowImprovement: value })
              }
            />
            <div className="review-form__footer">
              <span role="status">
                {message ??
                  (dirty
                    ? '有未保存的修改。'
                    : data.exists
                      ? '内容已与服务器同步。'
                      : '这一天还没有复盘。')}
              </span>
              <Button type="submit" variant="primary" loading={saving}>
                保存复盘
              </Button>
            </div>
          </form>
          <Statistics stats={data.statistics} />
        </div>
      )}
    </>
  )
}

function ReviewField({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        name={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="field__helper" />
    </div>
  )
}

function Statistics({ stats }: { stats: DailyStatistics }) {
  const items = [
    ['计划任务', `${stats.plannedCount} 项`],
    ['实际完成', `${stats.completedCount} 项`],
    ['计划完成率', formatRate(stats.completionRate)],
    ['重要任务完成', `${stats.importantCompletedCount} 项`],
    ['当前逾期', `${stats.overdueCount} 项`],
  ]
  return (
    <aside className="statistics" aria-label="当日自动统计">
      <h2>当日统计</h2>
      <dl>
        {items.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="num">{value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  )
}
