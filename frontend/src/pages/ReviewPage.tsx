import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type {
  DailyStatistics,
  ReviewInput,
  WeeklyReviewInput,
  WeeklyStatistics,
} from '../api/types'
import { useAsyncData } from '../app/useAsyncData'
import {
  formatDate,
  formatRate,
  formatShortDate,
  shiftDate,
  todayInShanghai,
  weekStartOf,
} from '../app/dates'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { ErrorState, LoadingState } from '../components/AsyncState'
import { AiReviewPanel } from '../components/AiReviewPanel'

const blankDaily: ReviewInput = {
  wentWell: null,
  obstacles: null,
  tomorrowImprovement: null,
}

const blankWeekly: WeeklyReviewInput = {
  highlights: null,
  blockers: null,
  nextWeekFocus: null,
}

const DAILY_SECTIONS = [
  { key: 'wentWell', label: '做得好' },
  { key: 'obstacles', label: '问题或阻碍' },
  { key: 'tomorrowImprovement', label: '明日改进' },
]

const WEEKLY_SECTIONS = [
  { key: 'highlights', label: '本周亮点' },
  { key: 'blockers', label: '主要阻塞与消耗' },
  { key: 'nextWeekFocus', label: '下周核心聚焦' },
]

function mergeText(current: string | null, incoming: string, append: boolean) {
  const cleanIncoming = incoming.trim()
  if (!cleanIncoming) return current
  if (!append || !current?.trim()) return cleanIncoming
  return `${current.trim()}\n${cleanIncoming}`
}

export function ReviewPage() {
  const [params, setParams] = useSearchParams()
  const mode = params.get('mode') === 'weekly' ? 'weekly' : 'daily'
  const date = params.get('date') ?? todayInShanghai()
  const weekStart = weekStartOf(date)

  const dailyLoader = useCallback(() => api.review(date), [date])
  const weeklyLoader = useCallback(
    () => api.weeklyReview(weekStart),
    [weekStart],
  )
  const dailyState = useAsyncData(dailyLoader)
  const weeklyState = useAsyncData(weeklyLoader)

  const [dailyForm, setDailyForm] = useState<ReviewInput>(blankDaily)
  const [dailySaved, setDailySaved] = useState<ReviewInput>(blankDaily)
  const [dailyVersion, setDailyVersion] = useState<string | null>(null)

  const [weeklyForm, setWeeklyForm] = useState<WeeklyReviewInput>(blankWeekly)
  const [weeklySaved, setWeeklySaved] = useState<WeeklyReviewInput>(blankWeekly)
  const [weeklyVersion, setWeeklyVersion] = useState<string | null>(null)

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const currentDailyKey = dailyState.data
    ? `${dailyState.data.date}-${dailyState.data.updatedAt}`
    : null
  if (dailyState.data && currentDailyKey !== dailyVersion) {
    const value = {
      wentWell: dailyState.data.wentWell,
      obstacles: dailyState.data.obstacles,
      tomorrowImprovement: dailyState.data.tomorrowImprovement,
    }
    setDailyVersion(currentDailyKey)
    setDailyForm(value)
    setDailySaved(value)
    setMessage(null)
  }

  const currentWeeklyKey = weeklyState.data
    ? `${weeklyState.data.weekStart}-${weeklyState.data.updatedAt}`
    : null
  if (weeklyState.data && currentWeeklyKey !== weeklyVersion) {
    const value = {
      highlights: weeklyState.data.highlights,
      blockers: weeklyState.data.blockers,
      nextWeekFocus: weeklyState.data.nextWeekFocus,
    }
    setWeeklyVersion(currentWeeklyKey)
    setWeeklyForm(value)
    setWeeklySaved(value)
    setMessage(null)
  }

  const dirty =
    mode === 'daily'
      ? JSON.stringify(dailyForm) !== JSON.stringify(dailySaved)
      : JSON.stringify(weeklyForm) !== JSON.stringify(weeklySaved)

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

  function switchMode(nextMode: 'daily' | 'weekly') {
    if (nextMode === mode) return
    if (dirty && !window.confirm('复盘尚未保存，确定切换视图吗？')) return
    const next = new URLSearchParams(params)
    if (nextMode === 'weekly') next.set('mode', 'weekly')
    else next.delete('mode')
    setParams(next)
    setMessage(null)
    setSaveError(null)
  }

  function changeDate(value: string) {
    if (dirty && !window.confirm('复盘尚未保存，确定切换日期吗？')) return
    const next = new URLSearchParams(params)
    if (value === todayInShanghai()) next.delete('date')
    else next.set('date', value)
    setParams(next)
  }

  async function submitDaily(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setSaveError(null)
    setMessage(null)
    try {
      const result = await api.saveReview(date, dailyForm)
      const value = {
        wentWell: result.wentWell,
        obstacles: result.obstacles,
        tomorrowImprovement: result.tomorrowImprovement,
      }
      setDailyVersion(`${result.date}-${result.updatedAt}`)
      setDailyForm(value)
      setDailySaved(value)
      dailyState.setData(result)
      setMessage('复盘已保存。')
    } catch (reason) {
      setSaveError(
        reason instanceof Error ? reason.message : '保存失败，请重试。',
      )
    } finally {
      setSaving(false)
    }
  }

  async function submitWeekly(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setSaveError(null)
    setMessage(null)
    try {
      const result = await api.saveWeeklyReview(weekStart, weeklyForm)
      const value = {
        highlights: result.highlights,
        blockers: result.blockers,
        nextWeekFocus: result.nextWeekFocus,
      }
      setWeeklyVersion(`${result.weekStart}-${result.updatedAt}`)
      setWeeklyForm(value)
      setWeeklySaved(value)
      weeklyState.setData(result)
      setMessage('周复盘已保存。')
    } catch (reason) {
      setSaveError(
        reason instanceof Error ? reason.message : '保存失败，请重试。',
      )
    } finally {
      setSaving(false)
    }
  }

  const loading = mode === 'daily' ? dailyState.loading : weeklyState.loading
  const error = mode === 'daily' ? dailyState.error : weeklyState.error
  const reload = mode === 'daily' ? dailyState.reload : weeklyState.reload

  const hasExistingText =
    mode === 'daily'
      ? Boolean(
          dailyForm.wentWell?.trim() ||
            dailyForm.obstacles?.trim() ||
            dailyForm.tomorrowImprovement?.trim(),
        )
      : Boolean(
          weeklyForm.highlights?.trim() ||
            weeklyForm.blockers?.trim() ||
            weeklyForm.nextWeekFocus?.trim(),
        )

  return (
    <>
      <PageHeader
        title={mode === 'daily' ? '写下今天，改进明天。' : '每周复盘，校准节奏。'}
        description={
          mode === 'daily'
            ? '每个自然日一份复盘，可结合 AI 流式草稿反复补充和修改。'
            : '按自然周聚合四象限完成分布与专注时长，看清一周真正推进了什么。'
        }
        action={
          <div className="segmented" role="tablist" aria-label="复盘周期">
            <Button
              variant={mode === 'daily' ? 'primary' : 'secondary'}
              aria-pressed={mode === 'daily'}
              onClick={() => switchMode('daily')}
            >
              每日复盘
            </Button>
            <Button
              variant={mode === 'weekly' ? 'primary' : 'secondary'}
              aria-pressed={mode === 'weekly'}
              onClick={() => switchMode('weekly')}
            >
              每周复盘
            </Button>
          </div>
        }
      />

      <div className="review-toolbar">
        <div className="date-navigation">
          <Button
            className="icon-button"
            onClick={() =>
              changeDate(shiftDate(date, mode === 'daily' ? -1 : -7))
            }
            aria-label={mode === 'daily' ? '前一天' : '上一周'}
          >
            <CaretLeft size={22} aria-hidden="true" />
          </Button>
          <div className="field">
            <label htmlFor="review-date">
              {mode === 'daily' ? '复盘日期' : '所在周日期'}
            </label>
            <input
              id="review-date"
              type="date"
              value={date}
              onChange={(event) => changeDate(event.target.value)}
            />
          </div>
          <Button
            className="icon-button"
            onClick={() =>
              changeDate(shiftDate(date, mode === 'daily' ? 1 : 7))
            }
            aria-label={mode === 'daily' ? '后一天' : '下一周'}
          >
            <CaretRight size={22} aria-hidden="true" />
          </Button>
        </div>
      </div>

      {loading && <LoadingState label="正在读取复盘" />}
      {error && <ErrorState message={error} retry={reload} />}

      {!loading && !error && (
        <AiReviewPanel
          key={`${mode}-${mode === 'daily' ? date : weekStart}`}
          mode={mode}
          date={mode === 'daily' ? date : weekStart}
          sectionsMeta={mode === 'daily' ? DAILY_SECTIONS : WEEKLY_SECTIONS}
          hasExistingText={hasExistingText}
          onApply={(draftSections, strategy) => {
            const append = strategy === 'append'
            if (mode === 'daily') {
              setDailyForm((current) => ({
                wentWell: mergeText(
                  current.wentWell,
                  draftSections.wentWell ?? '',
                  append,
                ),
                obstacles: mergeText(
                  current.obstacles,
                  draftSections.obstacles ?? '',
                  append,
                ),
                tomorrowImprovement: mergeText(
                  current.tomorrowImprovement,
                  draftSections.tomorrowImprovement ?? '',
                  append,
                ),
              }))
            } else {
              setWeeklyForm((current) => ({
                highlights: mergeText(
                  current.highlights,
                  draftSections.highlights ?? '',
                  append,
                ),
                blockers: mergeText(
                  current.blockers,
                  draftSections.blockers ?? '',
                  append,
                ),
                nextWeekFocus: mergeText(
                  current.nextWeekFocus,
                  draftSections.nextWeekFocus ?? '',
                  append,
                ),
              }))
            }
            setMessage('已填入草稿，确认后点击保存即可同步。')
          }}
        />
      )}

      {mode === 'daily' && dailyState.data && !loading && (
        <div className="review-layout">
          <form className="review-form" onSubmit={submitDaily}>
            <h2>{formatDate(date)}</h2>
            {saveError && (
              <p className="form-error" role="alert">
                {saveError}
              </p>
            )}
            <ReviewField
              id="went-well"
              label="做得好"
              value={dailyForm.wentWell ?? ''}
              onChange={(value) =>
                setDailyForm({ ...dailyForm, wentWell: value })
              }
            />
            <ReviewField
              id="obstacles"
              label="问题或阻碍"
              value={dailyForm.obstacles ?? ''}
              onChange={(value) =>
                setDailyForm({ ...dailyForm, obstacles: value })
              }
            />
            <ReviewField
              id="tomorrow"
              label="明日改进"
              value={dailyForm.tomorrowImprovement ?? ''}
              onChange={(value) =>
                setDailyForm({ ...dailyForm, tomorrowImprovement: value })
              }
            />
            <div className="review-form__footer">
              <span role="status">
                {message ??
                  (dirty
                    ? '有未保存的修改。'
                    : dailyState.data.exists
                      ? '内容已与服务器同步。'
                      : '这一天还没有复盘。')}
              </span>
              <Button type="submit" variant="primary" loading={saving}>
                保存复盘
              </Button>
            </div>
          </form>
          <DailyStatsAside stats={dailyState.data.statistics} />
        </div>
      )}

      {mode === 'weekly' && weeklyState.data && !loading && (
        <div className="review-layout">
          <form className="review-form" onSubmit={submitWeekly}>
            <h2>
              {formatShortDate(weeklyState.data.weekStart)} 至{' '}
              {formatShortDate(weeklyState.data.weekEnd)}
            </h2>
            {saveError && (
              <p className="form-error" role="alert">
                {saveError}
              </p>
            )}
            <ReviewField
              id="weekly-highlights"
              label="本周亮点"
              value={weeklyForm.highlights ?? ''}
              onChange={(value) =>
                setWeeklyForm({ ...weeklyForm, highlights: value })
              }
            />
            <ReviewField
              id="weekly-blockers"
              label="主要阻塞与消耗"
              value={weeklyForm.blockers ?? ''}
              onChange={(value) =>
                setWeeklyForm({ ...weeklyForm, blockers: value })
              }
            />
            <ReviewField
              id="weekly-next"
              label="下周核心聚焦"
              value={weeklyForm.nextWeekFocus ?? ''}
              onChange={(value) =>
                setWeeklyForm({ ...weeklyForm, nextWeekFocus: value })
              }
            />
            <div className="review-form__footer">
              <span role="status">
                {message ??
                  (dirty
                    ? '有未保存的修改。'
                    : weeklyState.data.exists
                      ? '周复盘已与服务器同步。'
                      : '这一周还没有写周复盘。')}
              </span>
              <Button type="submit" variant="primary" loading={saving}>
                保存周复盘
              </Button>
            </div>
          </form>
          <WeeklyStatsAside stats={weeklyState.data.statistics} />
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

function DailyStatsAside({ stats }: { stats: DailyStatistics }) {
  const items = [
    ['计划任务', `${stats.plannedCount} 项`],
    ['实际完成', `${stats.completedCount} 项`],
    ['计划完成率', formatRate(stats.completionRate)],
    ['重要任务完成', `${stats.importantCompletedCount} 项`],
    ['当日专注', `${stats.focusMinutes ?? 0} 分钟`],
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

function WeeklyStatsAside({ stats }: { stats: WeeklyStatistics }) {
  const items = [
    ['本周计划', `${stats.plannedCount} 项`],
    ['本周完成', `${stats.completedCount} 项`],
    ['周完成率', formatRate(stats.completionRate)],
    ['累计专注', `${stats.totalFocusMinutes} 分钟`],
    ['已写日复盘', `${stats.reviewedDays} 天`],
    ['Q1 重要紧急', `${stats.quadrantBreakdown.Q1 ?? 0} 项`],
    ['Q2 重要不紧急', `${stats.quadrantBreakdown.Q2 ?? 0} 项`],
    ['Q3 不重要紧急', `${stats.quadrantBreakdown.Q3 ?? 0} 项`],
    ['Q4 不重要不紧急', `${stats.quadrantBreakdown.Q4 ?? 0} 项`],
  ]
  return (
    <aside className="statistics" aria-label="本周自动统计">
      <h2>本周统计</h2>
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
