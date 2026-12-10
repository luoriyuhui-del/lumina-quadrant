import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Leaf, Plus } from '@phosphor-icons/react'
import { api } from '../api/client'
import type {
  MorningBriefing,
  Task,
  TodayDashboard,
  TodayTasks,
} from '../api/types'
import { useAsyncData } from '@/hooks/useAsyncData'
import { setAmbientTone } from '@/stores/ambient'
import { consumeFocusSessionForTask } from '@/stores/focusSession'
import { toast } from '@/stores/toast'
import { todayInShanghai } from '@/lib/dates'
import { quadrantPriority, quadrantTitles } from '@/lib/quadrants'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { ErrorState, LoadingState } from '../components/AsyncState'
import { TaskItem } from '../components/TaskItem'
import { TaskDialog } from '../components/TaskDialog'
import { TodayAside } from '../components/TodayAside'
import { FocusTimer } from '../components/FocusTimer'
import { NextUp } from '../components/NextUp'
import { PerspectiveList } from '../components/PerspectiveList'
import { MorningBriefingCard } from '../components/MorningBriefingCard'

function isOpen(task: Task) {
  return task.status === 'TODO' || task.status === 'IN_PROGRESS'
}

/** 逾期 → 今天 → 其余精选待做（Q1 最前）。同一件不重复出现。 */
function pickCandidates(today: TodayTasks, fallback: Task[]): Task[] {
  const seen = new Set<number>()
  const out: Task[] = []
  const push = (task: Task) => {
    if (seen.has(task.id) || !isOpen(task)) return
    seen.add(task.id)
    out.push(task)
  }
  today.overdue.forEach(push)
  today.today.forEach(push)
  fallback
    .filter(isOpen)
    .sort((a, b) => quadrantPriority[a.quadrant] - quadrantPriority[b.quadrant])
    .forEach(push)
  return out
}

function reasonFor(task: Task, today: TodayTasks) {
  if (today.overdue.some((item) => item.id === task.id)) return '逾期'
  if (today.today.some((item) => item.id === task.id)) return '今天'
  if (task.status === 'IN_PROGRESS') return '进行中'
  return '还没开始'
}

/**
 * 局部 Patch 今日工作台缓存：
 * 新建、完成、开始、顺延、取消或重新打开单条任务后，直接精准更新内存快照与 SWR 缓存，
 * 避免再次整页 reload 引发多次冗余网络请求（新建任务请求数 6 → 1）。
 */
function patchDashboardWithTask(
  prev: TodayDashboard,
  updated: Task,
  todayKey: string,
): TodayDashboard {
  const without = (list: Task[]) => list.filter((item) => item.id !== updated.id)
  let overdue = without(prev.today.overdue)
  let today = without(prev.today.today)
  let completedToday = without(prev.today.completedToday)
  let fallbackCandidates = without(prev.fallbackCandidates)
  let recentCompleted = without(prev.recentCompleted)

  const wasCompletedToday = prev.today.completedToday.some(
    (item) => item.id === updated.id,
  )

  if (isOpen(updated)) {
    if (updated.plannedDate && updated.plannedDate < todayKey) {
      overdue = [updated, ...overdue]
    } else if (updated.plannedDate === todayKey) {
      today = [updated, ...today]
    } else {
      fallbackCandidates = [updated, ...fallbackCandidates].sort(
        (a, b) => quadrantPriority[a.quadrant] - quadrantPriority[b.quadrant],
      )
    }
  } else if (updated.status === 'COMPLETED') {
    const belongsToday =
      updated.plannedDate === todayKey ||
      (!updated.plannedDate &&
        Boolean(updated.completedAt?.startsWith(todayKey)))
    if (belongsToday) {
      completedToday = [updated, ...completedToday]
    }
    recentCompleted = [updated, ...recentCompleted].slice(0, 3)
  }

  const isCompletedToday = completedToday.some((item) => item.id === updated.id)
  const completedDelta =
    (isCompletedToday ? 1 : 0) - (wasCompletedToday ? 1 : 0)
  const trends7d =
    prev.trends7d && completedDelta !== 0
      ? {
          ...prev.trends7d,
          items: prev.trends7d.items.map((item) =>
            item.date === todayKey
              ? {
                  ...item,
                  completedCount: Math.max(
                    0,
                    item.completedCount + completedDelta,
                  ),
                }
              : item,
          ),
        }
      : prev.trends7d

  return {
    ...prev,
    today: { overdue, today, completedToday },
    fallbackCandidates,
    recentCompleted,
    trends7d,
  }
}

export function TodayPage() {
  const navigate = useNavigate()
  const todayKey = todayInShanghai()
  const loader = useCallback(
    (signal: AbortSignal): Promise<TodayDashboard> =>
      api.todayDashboard(todayKey, signal),
    [todayKey],
  )
  const { data, error, loading, reload, setData } = useAsyncData(loader, {
    cacheKey: `today:${todayKey}`,
  })
  const [creating, setCreating] = useState(false)
  const [skipped, setSkipped] = useState<number[]>([])
  const [focusTask, setFocusTask] = useState<Task | null>(null)
  const [restBusy, setRestBusy] = useState(false)
  const restBusyRef = useRef(false)
  const [showOverdueInRest, setShowOverdueInRest] = useState(false)
  const [restNoteDraft, setRestNoteDraft] = useState<string | null>(null)
  const [liveBriefing, setLiveBriefing] = useState<MorningBriefing | null>(null)
  const isRestDay = Boolean(data?.restDay?.active)
  const restNoteValue = restNoteDraft ?? data?.restDay?.note ?? ''
  const activeBriefing =
    liveBriefing && liveBriefing.date === todayKey
      ? liveBriefing
      : (data?.morningBriefing ?? null)

  const handleTaskMutated = useCallback(
    (updated?: Task) => {
      if (updated && data) {
        setData(patchDashboardWithTask(data, updated, todayKey))
        return
      }
      reload()
    },
    [data, reload, setData, todayKey],
  )

  async function toggleRestDay() {
    if (restBusyRef.current) return
    restBusyRef.current = true
    setRestBusy(true)
    try {
      if (isRestDay) {
        const updated = await api.disableRestDay(todayKey)
        setRestNoteDraft(null)
        if (data) {
          setData({ ...data, restDay: updated })
        }
        toast.info('已结束今日休整', '恢复正常推进节奏')
      } else {
        const updated = await api.enableRestDay(
          todayKey,
          restNoteValue.trim() || '护眼休息，放松充电',
        )
        setRestNoteDraft(null)
        setShowOverdueInRest(false)
        if (data) {
          setData({ ...data, restDay: updated })
        }
        toast.success('已开启今日休整模式', '逾期红字已柔和收起，安心休息吧')
      }
    } catch {
      toast.error('休整状态更新失败', '请稍后重试')
    } finally {
      restBusyRef.current = false
      setRestBusy(false)
    }
  }

  async function saveRestNote() {
    if (restBusyRef.current || !isRestDay) return
    restBusyRef.current = true
    setRestBusy(true)
    try {
      const updated = await api.enableRestDay(todayKey, restNoteValue)
      setRestNoteDraft(null)
      if (data) {
        setData({ ...data, restDay: updated })
      }
      toast.success('已保存休整备注')
    } catch {
      toast.error('备注保存失败')
    } finally {
      restBusyRef.current = false
      setRestBusy(false)
    }
  }

  const allKnownTasks = useMemo(() => {
    if (!data) return []
    const map = new Map<number, Task>()
    for (const list of [
      data.today.overdue,
      data.today.today,
      data.fallbackCandidates,
      data.today.completedToday,
      data.recentCompleted,
    ]) {
      for (const item of list) {
        if (!map.has(item.id)) map.set(item.id, item)
      }
    }
    return Array.from(map.values())
  }, [data])

  const candidates = useMemo(
    () => (data ? pickCandidates(data.today, data.fallbackCandidates) : []),
    [data],
  )
  const nextTask =
    candidates.find((task) => !skipped.includes(task.id)) ??
    candidates[0] ??
    null

  useEffect(() => {
    setAmbientTone(
      isRestDay ? 'Q4' : (focusTask?.quadrant ?? nextTask?.quadrant ?? 'neutral'),
    )
    return () => setAmbientTone('neutral')
  }, [isRestDay, focusTask?.quadrant, nextTask?.quadrant])

  function swap() {
    if (!nextTask) return
    setSkipped((current) => {
      const next = [...current, nextTask.id]
      return candidates.every((task) => next.includes(task.id)) ? [] : next
    })
  }

  async function startAndFocus(task: Task) {
    if (task.status === 'TODO') {
      try {
        const started = await api.taskAction(task.id, 'start')
        handleTaskMutated(started)
        setFocusTask(started)
        return
      } catch {
        toast.error('无法开始任务', '请稍后重试')
        return
      }
    }
    setFocusTask(task)
  }

  async function stopTask(task: Task) {
    try {
      const stopped = await api.taskAction(task.id, 'stop')
      const settled = consumeFocusSessionForTask(task.id)
      if (settled) {
        void api
          .recordFocusSession({ ...settled, completed: false })
          .catch(() => {
            /* 静默上报，不打断主操作 */
          })
      }
      handleTaskMutated(stopped)
      toast.info('已停止任务', `${task.title} · 已退回待开始`)
    } catch {
      toast.error('停止任务失败', '请稍后重试')
    }
  }

  const focusId = nextTask?.id
  const doneGroup =
    data && data.today.completedToday.length > 0
      ? { key: 'done', title: '已完成', tasks: data.today.completedToday }
      : { key: 'recent', title: '最近完成', tasks: data?.recentCompleted ?? [] }
  const overdueTasks = data
    ? data.today.overdue.filter((task) => task.id !== focusId)
    : []
  const groups = data
    ? [
        ...(!isRestDay || showOverdueInRest
          ? [
              {
                key: 'overdue',
                title: '逾期',
                tasks: overdueTasks,
              },
            ]
          : []),
        {
          key: 'today',
          title: '今天',
          tasks: data.today.today.filter((task) => task.id !== focusId),
        },
        doneGroup,
      ].filter((group) => group.tasks.length > 0)
    : []

  return (
    <>
      <PageHeader
        title={isRestDay ? '今日休整中。' : '今天，先做重要的事。'}
        description={
          isRestDay
            ? '逾期提醒已暂缓，安心休息。'
            : '逾期、今日执行和已完成，按实际进度排列。'
        }
        action={
          <div className="page-header__actions">
            <Button
              variant={isRestDay ? 'secondary' : 'text'}
              className={`rest-toggle-btn${isRestDay ? ' is-active' : ''}`}
              loading={restBusy}
              onClick={toggleRestDay}
            >
              <Leaf size={15} aria-hidden="true" />
              {isRestDay ? '结束休整' : '今日休整'}
            </Button>
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus size={20} aria-hidden="true" />
              新建任务
            </Button>
          </div>
        }
      />
      {loading && <LoadingState label="正在整理今日任务" />}
      {error && <ErrorState message={error} retry={reload} />}
      {data && (
        <div className="today-layout">
          <div className="today-main">
            {isRestDay && (
              <section className="rest-day-card" aria-label="今日休整">
                <div className="rest-day-card__head">
                  <span className="rest-day-card__badge">
                    <Leaf size={14} aria-hidden="true" />
                    休整模式
                  </span>
                  {overdueTasks.length > 0 && (
                    <button
                      type="button"
                      className="rest-day-card__reveal"
                      onClick={() => setShowOverdueInRest((open) => !open)}
                    >
                      {showOverdueInRest
                        ? '收起逾期'
                        : `已暂缓 ${overdueTasks.length} 项逾期 · 查看`}
                    </button>
                  )}
                </div>
                <div className="rest-day-card__note-row">
                  <input
                    type="text"
                    className="rest-day-card__input"
                    value={restNoteValue}
                    maxLength={255}
                    placeholder="休整备注（可选）"
                    onChange={(event) => setRestNoteDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void saveRestNote()
                      }
                    }}
                  />
                  <Button
                    variant="secondary"
                    loading={restBusy}
                    onClick={saveRestNote}
                  >
                    保存
                  </Button>
                </div>
              </section>
            )}
            <MorningBriefingCard
              date={todayKey}
              briefing={activeBriefing}
              tasks={allKnownTasks}
              onUpdated={setLiveBriefing}
              onStartFocus={(task) => void startAndFocus(task)}
              onTasksChanged={handleTaskMutated}
            />
            {nextTask ? (
              <NextUp
                task={nextTask}
                reason={reasonFor(nextTask, data.today)}
                onStart={startAndFocus}
                onStop={stopTask}
                onSwap={candidates.length > 1 ? swap : undefined}
              />
            ) : (
              <section className="today-empty">
                <p className="today-empty__title">今天没有待办了。</p>
                <p className="today-empty__detail">
                  要么是真做完了，要么是还没记下来。两种都正常。
                </p>
                <div className="today-empty__actions">
                  <Button variant="primary" onClick={() => setCreating(true)}>
                    <Plus size={16} aria-hidden="true" />
                    记一笔
                  </Button>
                </div>
              </section>
            )}

            <PerspectiveList className="today-groups">
              {groups.map((group) => (
                <TaskGroup
                  key={group.key}
                  title={group.title}
                  tasks={group.tasks}
                  onChanged={handleTaskMutated}
                  onStartFocus={setFocusTask}
                />
              ))}
            </PerspectiveList>
          </div>
          <TodayAside
            trends={data.trends7d}
            review={data.yesterdayReview}
            todayKey={todayKey}
          />
        </div>
      )}
      {creating && (
        <TaskDialog
          open
          task={null}
          defaultDate={todayKey}
          onClose={() => setCreating(false)}
          onSaved={handleTaskMutated}
        />
      )}
      {focusTask && (
        <FocusTimer
          tasks={allKnownTasks.filter((t) => t.quadrant === focusTask.quadrant)}
          quadrant={{
            id: focusTask.quadrant,
            title: quadrantTitles[focusTask.quadrant],
          }}
          pinnedTaskId={focusTask.id}
          onClose={() => setFocusTask(null)}
          onReturnToBoard={() => {
            setFocusTask(null)
            navigate('/tasks')
          }}
          onCompleted={handleTaskMutated}
        />
      )}
    </>
  )
}

function TaskGroup({
  title,
  tasks,
  onChanged,
  onStartFocus,
}: {
  title: string
  tasks: Task[]
  onChanged: (updated?: Task) => void
  onStartFocus: (task: Task) => void
}) {
  return (
    <section className="task-group" aria-labelledby={`group-${title}`}>
      <div className="section-heading">
        <h2 id={`group-${title}`}>{title}</h2>
        <span className="num">{tasks.length} 项</span>
      </div>
      <div className="task-list">
        {tasks.map((task) => (
          <div key={task.id} data-perspective-item="">
            <TaskItem
              task={task}
              onChanged={onChanged}
              onStartFocus={onStartFocus}
            />
          </div>
        ))}
      </div>
    </section>
  )
}
