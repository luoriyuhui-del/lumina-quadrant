import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import {
  CaretLeft,
  CaretRight,
  DownloadSimple,
  Eraser,
} from '@phosphor-icons/react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type {
  DailyStatistics,
  ReviewInput,
  WeeklyReviewInput,
  WeeklyStatistics,
} from '../api/types'
import { useAsyncData } from '@/hooks/useAsyncData'
import {
  buildDailyReviewMarkdown,
  buildWeeklyReviewMarkdown,
  downloadTextFile,
} from '@/lib/exporters'
import { toast } from '@/stores/toast'
import {
  formatDate,
  formatRate,
  formatShortDate,
  shiftDate,
  todayInShanghai,
  weekStartOf,
} from '@/lib/dates'
import { formatClockTime } from '@/lib/timing'
import { Button } from '../components/Button'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { MorphButton } from '../components/MorphButton'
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

function normalizeDaily(input: ReviewInput): ReviewInput {
  return {
    wentWell: input.wentWell?.trim() ? input.wentWell : null,
    obstacles: input.obstacles?.trim() ? input.obstacles : null,
    tomorrowImprovement: input.tomorrowImprovement?.trim()
      ? input.tomorrowImprovement
      : null,
  }
}

function normalizeWeekly(input: WeeklyReviewInput): WeeklyReviewInput {
  return {
    highlights: input.highlights?.trim() ? input.highlights : null,
    blockers: input.blockers?.trim() ? input.blockers : null,
    nextWeekFocus: input.nextWeekFocus?.trim() ? input.nextWeekFocus : null,
  }
}

function sameDaily(a: ReviewInput, b: ReviewInput): boolean {
  const na = normalizeDaily(a)
  const nb = normalizeDaily(b)
  return (
    na.wentWell === nb.wentWell &&
    na.obstacles === nb.obstacles &&
    na.tomorrowImprovement === nb.tomorrowImprovement
  )
}

function sameWeekly(a: WeeklyReviewInput, b: WeeklyReviewInput): boolean {
  const na = normalizeWeekly(a)
  const nb = normalizeWeekly(b)
  return (
    na.highlights === nb.highlights &&
    na.blockers === nb.blockers &&
    na.nextWeekFocus === nb.nextWeekFocus
  )
}

function mergeText(current: string | null, incoming: string, append: boolean) {
  const cleanIncoming = incoming.trim()
  if (!cleanIncoming) return current
  if (!append || !current?.trim()) return cleanIncoming
  return `${current.trim()}\n${cleanIncoming}`
}

type PendingLeaveAction =
  | { kind: 'navigate'; href: string; external: boolean }
  | { kind: 'mode'; nextMode: 'daily' | 'weekly' }
  | { kind: 'date'; value: string }

export function ReviewPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const mode = params.get('mode') === 'weekly' ? 'weekly' : 'daily'
  const date = params.get('date') ?? todayInShanghai()
  const weekStart = weekStartOf(date)

  const dailyLoader = useCallback(
    (signal: AbortSignal) => api.review(date, signal),
    [date],
  )
  const weeklyLoader = useCallback(
    (signal: AbortSignal) => api.weeklyReview(weekStart, signal),
    [weekStart],
  )
  // 按视图懒加载（日/周只请求当前激活视图，且日复盘已内嵌 restDay，进入复盘页请求数 3 → 1）
  const dailyState = useAsyncData(dailyLoader, {
    cacheKey: `review:daily:${date}`,
    enabled: mode === 'daily',
  })
  const weeklyState = useAsyncData(weeklyLoader, {
    cacheKey: `review:weekly:${weekStart}`,
    enabled: mode === 'weekly',
  })

  const [dailyForm, setDailyForm] = useState<ReviewInput>(blankDaily)
  const [dailySaved, setDailySaved] = useState<ReviewInput>(blankDaily)
  const [dailyVersion, setDailyVersion] = useState<string | null>(null)

  const [weeklyForm, setWeeklyForm] = useState<WeeklyReviewInput>(blankWeekly)
  const [weeklySaved, setWeeklySaved] = useState<WeeklyReviewInput>(blankWeekly)
  const [weeklyVersion, setWeeklyVersion] = useState<string | null>(null)

  const [saving, setSaving] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [pendingLeave, setPendingLeave] = useState<PendingLeaveAction | null>(
    null,
  )
  const [saveError, setSaveError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const justSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeContextRef = useRef({ mode, date, weekStart })
  const latestDailyFormRef = useRef(dailyForm)
  const latestWeeklyFormRef = useRef(weeklyForm)

  useEffect(() => {
    return () => {
      if (justSavedTimerRef.current) clearTimeout(justSavedTimerRef.current)
    }
  }, [])

  useEffect(() => {
    activeContextRef.current = { mode, date, weekStart }
  }, [mode, date, weekStart])

  useEffect(() => {
    latestDailyFormRef.current = dailyForm
  }, [dailyForm])

  useEffect(() => {
    latestWeeklyFormRef.current = weeklyForm
  }, [weeklyForm])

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
    setSaveError(null)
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
    setSaveError(null)
  }

  const dirty =
    mode === 'daily'
      ? !sameDaily(dailyForm, dailySaved)
      : !sameWeekly(weeklyForm, weeklySaved)

  const isSynced =
    (mode === 'daily'
      ? Boolean(dailyState.data?.exists)
      : Boolean(weeklyState.data?.exists)) &&
    !dirty &&
    !saveError

  const loading = mode === 'daily' ? dailyState.loading : weeklyState.loading
  const error = mode === 'daily' ? dailyState.error : weeklyState.error
  const reload = mode === 'daily' ? dailyState.reload : weeklyState.reload

  const persistDaily = useCallback(
    async (targetDate: string, snapshot: ReviewInput): Promise<boolean> => {
      setSaving(true)
      setSaveError(null)
      setMessage(null)
      try {
        const result = await api.saveReview(targetDate, snapshot)
        // 若请求返回时用户已切走日期或视图，绝不污染当前表单
        if (
          activeContextRef.current.mode !== 'daily' ||
          activeContextRef.current.date !== targetDate
        ) {
          return true
        }
        const savedValue: ReviewInput = {
          wentWell: result.wentWell,
          obstacles: result.obstacles,
          tomorrowImprovement: result.tomorrowImprovement,
        }
        setDailyVersion(`${result.date}-${result.updatedAt}`)
        setDailySaved(savedValue)
        // 仅当用户在保存期间未继续输入新字时同步回表单，防止回滚新打的字
        if (sameDaily(latestDailyFormRef.current, snapshot)) {
          setDailyForm(savedValue)
        }
        dailyState.setData(result)
        const savedClock = formatClockTime()
        setMessage('复盘已保存。')
        toast.success(
          '每日复盘保存成功',
          `${formatDate(targetDate)} · ${savedClock} 已同步`,
        )
        setJustSaved(true)
        if (justSavedTimerRef.current) clearTimeout(justSavedTimerRef.current)
        justSavedTimerRef.current = setTimeout(() => setJustSaved(false), 1100)
        return true
      } catch (reason) {
        if (
          activeContextRef.current.mode === 'daily' &&
          activeContextRef.current.date === targetDate
        ) {
          setSaveError(
            reason instanceof Error ? reason.message : '保存失败，请重试。',
          )
        }
        return false
      } finally {
        setSaving(false)
      }
    },
    [dailyState],
  )

  const persistWeekly = useCallback(
    async (
      targetWeekStart: string,
      snapshot: WeeklyReviewInput,
    ): Promise<boolean> => {
      setSaving(true)
      setSaveError(null)
      setMessage(null)
      try {
        const result = await api.saveWeeklyReview(targetWeekStart, snapshot)
        if (
          activeContextRef.current.mode !== 'weekly' ||
          activeContextRef.current.weekStart !== targetWeekStart
        ) {
          return true
        }
        const savedValue: WeeklyReviewInput = {
          highlights: result.highlights,
          blockers: result.blockers,
          nextWeekFocus: result.nextWeekFocus,
        }
        setWeeklyVersion(`${result.weekStart}-${result.updatedAt}`)
        setWeeklySaved(savedValue)
        if (sameWeekly(latestWeeklyFormRef.current, snapshot)) {
          setWeeklyForm(savedValue)
        }
        weeklyState.setData(result)
        const savedClock = formatClockTime()
        setMessage('周复盘已保存。')
        toast.success(
          '每周复盘保存成功',
          `${formatShortDate(result.weekStart)} 至 ${formatShortDate(result.weekEnd)} · ${savedClock} 已同步`,
        )
        setJustSaved(true)
        if (justSavedTimerRef.current) clearTimeout(justSavedTimerRef.current)
        justSavedTimerRef.current = setTimeout(() => setJustSaved(false), 1100)
        return true
      } catch (reason) {
        if (
          activeContextRef.current.mode === 'weekly' &&
          activeContextRef.current.weekStart === targetWeekStart
        ) {
          setSaveError(
            reason instanceof Error ? reason.message : '保存失败，请重试。',
          )
        }
        return false
      } finally {
        setSaving(false)
      }
    },
    [weeklyState],
  )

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

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) =>
      dirty && event.preventDefault()
    const links = (event: MouseEvent) => {
      if (
        !dirty ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return
      }
      const target = event.target
      if (!(target instanceof Element)) return
      const anchor = target.closest('a[href]')
      if (!(anchor instanceof HTMLAnchorElement)) return
      if (anchor.hasAttribute('download') || anchor.target === '_blank') return

      let url: URL
      try {
        url = new URL(anchor.href, window.location.href)
      } catch {
        return
      }
      if (
        url.origin === window.location.origin &&
        url.pathname === window.location.pathname &&
        url.search === window.location.search &&
        url.hash === window.location.hash
      ) {
        return
      }

      event.preventDefault()
      event.stopPropagation()
      const external = url.origin !== window.location.origin
      setPendingLeave({
        kind: 'navigate',
        href: external ? url.href : `${url.pathname}${url.search}${url.hash}`,
        external,
      })
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', links, true)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('click', links, true)
    }
  }, [dirty])

  function applySwitchMode(nextMode: 'daily' | 'weekly') {
    const next = new URLSearchParams(params)
    if (nextMode === 'weekly') next.set('mode', 'weekly')
    else next.delete('mode')
    setParams(next)
    setJustSaved(false)
    setMessage(null)
    setSaveError(null)
  }

  function switchMode(nextMode: 'daily' | 'weekly') {
    if (nextMode === mode) return
    if (dirty) {
      setPendingLeave({ kind: 'mode', nextMode })
      return
    }
    applySwitchMode(nextMode)
  }

  function applyChangeDate(value: string) {
    const next = new URLSearchParams(params)
    if (value === todayInShanghai()) next.delete('date')
    else next.set('date', value)
    setJustSaved(false)
    setParams(next)
  }

  function changeDate(value: string) {
    if (!value || value === date) return
    if (dirty) {
      setPendingLeave({ kind: 'date', value })
      return
    }
    applyChangeDate(value)
  }

  function executeLeaveAction(action: PendingLeaveAction) {
    if (justSavedTimerRef.current) {
      clearTimeout(justSavedTimerRef.current)
      justSavedTimerRef.current = null
    }
    if (action.kind === 'navigate') {
      if (action.external) {
        window.location.assign(action.href)
      } else {
        navigate(action.href)
      }
      return
    }
    if (action.kind === 'mode') {
      applySwitchMode(action.nextMode)
      return
    }
    applyChangeDate(action.value)
  }

  function handleDiscardAndLeave() {
    if (saving) return
    const action = pendingLeave
    setPendingLeave(null)
    if (!action) return
    executeLeaveAction(action)
  }

  async function handleSaveAndLeave() {
    const action = pendingLeave
    if (!action || saving) return
    const ok =
      mode === 'daily'
        ? await persistDaily(date, dailyForm)
        : await persistWeekly(weekStart, weeklyForm)
    setPendingLeave(null)
    if (!ok) return
    executeLeaveAction(action)
  }

  async function submitDaily(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    if (dailyState.data?.exists && !dirty && !saveError) return
    await persistDaily(date, dailyForm)
  }

  async function submitWeekly(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    if (weeklyState.data?.exists && !dirty && !saveError) return
    await persistWeekly(weekStart, weeklyForm)
  }

  function handleConfirmClear() {
    setClearConfirmOpen(false)
    setJustSaved(false)
    setSaveError(null)
    if (mode === 'daily') {
      const previous = { ...dailyForm }
      const targetDate = date
      setDailyForm(blankDaily)
      setMessage('已清空当前输入内容。')
      toast.info('已清空当前复盘内容', '可直接重新填写，或点击撤销恢复', {
        action: {
          label: '撤销',
          onClick: () => {
            if (
              activeContextRef.current.mode === 'daily' &&
              activeContextRef.current.date === targetDate
            ) {
              setDailyForm(previous)
              setMessage('已恢复清空前的复盘内容。')
            }
          },
        },
      })
    } else {
      const previous = { ...weeklyForm }
      const targetWeekStart = weekStart
      setWeeklyForm(blankWeekly)
      setMessage('已清空当前周复盘输入内容。')
      toast.info('已清空当前周复盘内容', '可直接重新填写，或点击撤销恢复', {
        action: {
          label: '撤销',
          onClick: () => {
            if (
              activeContextRef.current.mode === 'weekly' &&
              activeContextRef.current.weekStart === targetWeekStart
            ) {
              setWeeklyForm(previous)
              setMessage('已恢复清空前的周复盘内容。')
            }
          },
        },
      })
    }
  }

  const statusText = saving
    ? '正在保存…'
    : dirty
      ? mode === 'daily'
        ? '有未保存修改，写完后请点击「保存复盘」。'
        : '有未保存修改，写完后请点击「保存周复盘」。'
      : (message ??
        (mode === 'daily'
          ? dailyState.data?.exists
            ? '内容已与服务器同步。'
            : '这一天还没有复盘。'
          : weeklyState.data?.exists
            ? '周复盘已与服务器同步。'
            : '这一周还没有写周复盘。'))

  function buildExportPayload(): {
    filename: string
    noteName: string
    markdown: string
  } | null {
    if (mode === 'daily' && dailyState.data) {
      const merged = {
        ...dailyState.data,
        wentWell: dailyForm.wentWell,
        obstacles: dailyForm.obstacles,
        tomorrowImprovement: dailyForm.tomorrowImprovement,
      }
      const noteName = `${date}-Lumina每日复盘`
      return {
        filename: `${noteName}.md`,
        noteName,
        markdown: buildDailyReviewMarkdown(merged, {
          restDay: dailyState.data.restDay?.active,
          restNote: dailyState.data.restDay?.note,
        }),
      }
    }
    if (mode === 'weekly' && weeklyState.data) {
      const merged = {
        ...weeklyState.data,
        highlights: weeklyForm.highlights,
        blockers: weeklyForm.blockers,
        nextWeekFocus: weeklyForm.nextWeekFocus,
      }
      const noteName = `${weekStart}-Lumina每周复盘`
      return {
        filename: `${noteName}.md`,
        noteName,
        markdown: buildWeeklyReviewMarkdown(merged),
      }
    }
    return null
  }

  function handleDownloadMd() {
    const payload = buildExportPayload()
    if (!payload) {
      toast.info('当前复盘尚未加载完成', '请稍候再试')
      return
    }
    const result = downloadTextFile(payload.filename, payload.markdown)
    if (result.ok) {
      toast.success('下载成功', `已导出 ${result.filename}`)
    } else {
      toast.error('下载失败', result.reason)
    }
  }

  return (
    <>
      <PageHeader
        title={mode === 'daily' ? '写下今天，改进明天。' : '每周复盘，校准节奏。'}
        description={
          mode === 'daily'
            ? '每个自然日一份复盘，写完点击保存即可同步，也可结合 AI 流式草稿反复补充。'
            : '按自然周聚合四象限完成分布与专注时长，写完点击保存即可同步，看清一周真正推进了什么。'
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

        {!loading && !error && (dailyState.data || weeklyState.data) && (
          <div className="review-export-bar" aria-label="Markdown 导出">
            <Button
              variant="secondary"
              className="has-tooltip"
              onClick={handleDownloadMd}
              data-tooltip="下载 Markdown 复盘文件（.md）"
              data-tooltip-pos="bottom"
              data-tooltip-align="end"
            >
              <DownloadSimple size={15} aria-hidden="true" />
              下载 .md
            </Button>
          </div>
        )}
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
            setMessage(
              mode === 'daily'
                ? '已填入草稿，确认后点击「保存复盘」即可同步。'
                : '已填入草稿，确认后点击「保存周复盘」即可同步。',
            )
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
                setDailyForm((current) => ({ ...current, wentWell: value }))
              }
            />
            <ReviewField
              id="obstacles"
              label="问题或阻碍"
              value={dailyForm.obstacles ?? ''}
              onChange={(value) =>
                setDailyForm((current) => ({ ...current, obstacles: value }))
              }
            />
            <ReviewField
              id="tomorrow"
              label="明日改进"
              value={dailyForm.tomorrowImprovement ?? ''}
              onChange={(value) =>
                setDailyForm((current) => ({
                  ...current,
                  tomorrowImprovement: value,
                }))
              }
            />
            <div className="review-form__footer">
              <span role="status">{statusText}</span>
              <div className="review-form__actions">
                <Button
                  type="button"
                  variant="text"
                  className="review-form__clear"
                  disabled={!hasExistingText || saving}
                  onClick={() => setClearConfirmOpen(true)}
                >
                  <Eraser size={14} aria-hidden="true" />
                  清空内容
                </Button>
                <MorphButton
                  type="submit"
                  variant={isSynced && !justSaved ? 'secondary' : 'primary'}
                  status={
                    saving
                      ? 'loading'
                      : saveError
                        ? 'error'
                        : justSaved && !dirty
                          ? 'success'
                          : 'idle'
                  }
                  loadingLabel="保存中…"
                  successLabel="已保存"
                  disabled={isSynced}
                >
                  {isSynced ? '已保存' : '保存复盘'}
                </MorphButton>
              </div>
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
                setWeeklyForm((current) => ({ ...current, highlights: value }))
              }
            />
            <ReviewField
              id="weekly-blockers"
              label="主要阻塞与消耗"
              value={weeklyForm.blockers ?? ''}
              onChange={(value) =>
                setWeeklyForm((current) => ({ ...current, blockers: value }))
              }
            />
            <ReviewField
              id="weekly-next"
              label="下周核心聚焦"
              value={weeklyForm.nextWeekFocus ?? ''}
              onChange={(value) =>
                setWeeklyForm((current) => ({
                  ...current,
                  nextWeekFocus: value,
                }))
              }
            />
            <div className="review-form__footer">
              <span role="status">{statusText}</span>
              <div className="review-form__actions">
                <Button
                  type="button"
                  variant="text"
                  className="review-form__clear"
                  disabled={!hasExistingText || saving}
                  onClick={() => setClearConfirmOpen(true)}
                >
                  <Eraser size={14} aria-hidden="true" />
                  清空内容
                </Button>
                <MorphButton
                  type="submit"
                  variant={isSynced && !justSaved ? 'secondary' : 'primary'}
                  status={
                    saving
                      ? 'loading'
                      : saveError
                        ? 'error'
                        : justSaved && !dirty
                          ? 'success'
                          : 'idle'
                  }
                  loadingLabel="保存中…"
                  successLabel="已保存"
                  disabled={isSynced}
                >
                  {isSynced ? '已保存' : '保存周复盘'}
                </MorphButton>
              </div>
            </div>
          </form>
          <WeeklyStatsAside stats={weeklyState.data.statistics} />
        </div>
      )}

      <ConfirmDialog
        open={clearConfirmOpen}
        title={mode === 'daily' ? '清空当前复盘内容？' : '清空当前周复盘内容？'}
        detail={
          mode === 'daily'
            ? `将清空 ${formatDate(date)} 表单中的三项输入内容，清空后仍可通过提示撤销或重新填写。`
            : '将清空本周复盘表单中的三项输入内容，清空后仍可通过提示撤销或重新填写。'
        }
        confirmLabel="确认清空"
        cancelLabel="保留内容"
        confirmVariant="danger"
        onConfirm={handleConfirmClear}
        onClose={() => setClearConfirmOpen(false)}
      />

      <UnsavedLeaveDialog
        open={pendingLeave !== null}
        title={
          pendingLeave?.kind === 'mode'
            ? '复盘尚未保存，确定切换视图吗？'
            : pendingLeave?.kind === 'date'
              ? '复盘尚未保存，确定切换日期吗？'
              : '复盘尚未保存，确定离开吗？'
        }
        detail={
          pendingLeave?.kind === 'mode'
            ? '当前表单还有未保存的修改。你可以直接保存并切换，或放弃本次修改。'
            : pendingLeave?.kind === 'date'
              ? '当前表单还有未保存的修改。你可以直接保存并切换，或放弃本次修改。'
              : '当前表单还有未保存的修改。你可以直接保存并离开，或放弃本次修改。'
        }
        cancelLabel={
          pendingLeave?.kind === 'navigate' ? '留在此页' : '继续编辑'
        }
        discardLabel={
          pendingLeave?.kind === 'navigate' ? '放弃并离开' : '放弃并切换'
        }
        saveLabel={
          pendingLeave?.kind === 'navigate' ? '保存并离开' : '保存并切换'
        }
        saving={saving}
        onCancel={() => {
          if (!saving) setPendingLeave(null)
        }}
        onDiscard={handleDiscardAndLeave}
        onSaveAndLeave={handleSaveAndLeave}
      />
    </>
  )
}

function UnsavedLeaveDialog({
  open,
  title,
  detail,
  cancelLabel,
  discardLabel,
  saveLabel,
  saving,
  onCancel,
  onDiscard,
  onSaveAndLeave,
}: {
  open: boolean
  title: string
  detail: string
  cancelLabel: string
  discardLabel: string
  saveLabel: string
  saving: boolean
  onCancel: () => void
  onDiscard: () => void
  onSaveAndLeave: () => void | Promise<unknown>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const openRef = useRef(open)
  const titleId = useId()

  useEffect(() => {
    openRef.current = open
    const dialog = ref.current
    if (!dialog) return
    if (open) {
      const active = document.activeElement
      if (active instanceof HTMLElement && !dialog.contains(active)) {
        previousFocusRef.current = active
      }
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal()
        } else {
          dialog.setAttribute('open', '')
        }
      }
    } else {
      if (dialog.open || dialog.hasAttribute('open')) {
        if (typeof dialog.close === 'function') {
          dialog.close()
        } else {
          dialog.removeAttribute('open')
        }
      }
      const target = previousFocusRef.current
      previousFocusRef.current = null
      if (target && target.isConnected) {
        target.focus()
      }
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      className="dialog dialog--confirm"
      onClose={() => {
        if (openRef.current && !saving) {
          onCancel()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) onCancel()
      }}
      aria-labelledby={titleId}
    >
      {open && (
        <>
          <h2 id={titleId}>{title}</h2>
          <p>{detail}</p>
          <div className="dialog__actions review-leave-dialog__actions">
            <Button onClick={onCancel} disabled={saving}>
              {cancelLabel}
            </Button>
            <Button variant="danger" onClick={onDiscard} disabled={saving}>
              {discardLabel}
            </Button>
            <Button
              variant="primary"
              loading={saving}
              disabled={saving}
              onClick={onSaveAndLeave}
            >
              {saveLabel}
            </Button>
          </div>
        </>
      )}
    </dialog>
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
