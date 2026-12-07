import { useCallback, useEffect, useMemo, useState } from 'react'
import { Leaf, Plus } from '@phosphor-icons/react'
import { api } from '../api/client'
import type {
  MorningBriefing,
  RestDay,
  Review,
  Task,
  TodayTasks,
  Trends,
} from '../api/types'
import { useAsyncData } from '../app/useAsyncData'
import { setAmbientTone } from '../app/ambient'
import { toast } from '../app/toast'
import { shiftDate, todayInShanghai } from '../app/dates'
import { quadrantPriority, quadrantTitles } from '../app/quadrants'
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

interface TodayBundle {
  today: TodayTasks
  all: Task[]
  trends: Trends | null
  review: Review | null
  restDay: RestDay | null
  briefing: MorningBriefing | null
}

function isOpen(task: Task) {
  return task.status === 'TODO' || task.status === 'IN_PROGRESS'
}

/** 逾期 → 今天 → 其余待做（Q1 最前）。同一件不重复出现。 */
function pickCandidates(today: TodayTasks, all: Task[]): Task[] {
  const seen = new Set<number>()
  const out: Task[] = []
  const push = (task: Task) => {
    if (seen.has(task.id) || !isOpen(task)) return
    seen.add(task.id)
    out.push(task)
  }
  today.overdue.forEach(push)
  today.today.forEach(push)
  all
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

export function TodayPage() {
  const todayKey = todayInShanghai()
  const loader = useCallback(
    async (signal: AbortSignal): Promise<TodayBundle> => {
      const todayDate = todayInShanghai()
      const [today, all, trends, review, restDay, briefing] = await Promise.all(
        [
          api.today(signal),
          api.tasks({}, signal),
          api.trends(7, signal).catch(() => null),
          api.review(shiftDate(todayDate, -1), signal).catch(() => null),
          api.restDay(todayDate, signal).catch(() => null),
          typeof api.getMorningBriefing === 'function'
            ? api.getMorningBriefing(todayDate, signal).catch(() => null)
            : Promise.resolve(null),
        ],
      )
      return { today, all, trends, review, restDay, briefing }
    },
    [],
  )
  const { data, error, loading, reload } = useAsyncData(loader, {
    cacheKey: `today:${todayKey}`,
  })
  const [creating, setCreating] = useState(false)
  const [skipped, setSkipped] = useState<number[]>([])
  const [focusTask, setFocusTask] = useState<Task | null>(null)
  const [restBusy, setRestBusy] = useState(false)
  const [showOverdueInRest, setShowOverdueInRest] = useState(false)
  const [restNoteDraft, setRestNoteDraft] = useState<string | null>(null)
  const [liveBriefing, setLiveBriefing] = useState<MorningBriefing | null>(null)
  const isRestDay = Boolean(data?.restDay?.active)
  const restNoteValue = restNoteDraft ?? data?.restDay?.note ?? ''
  const activeBriefing =
    liveBriefing && liveBriefing.date === todayKey
      ? liveBriefing
      : (data?.briefing ?? null)

  async function toggleRestDay() {
    if (restBusy) return
    setRestBusy(true)
    try {
      if (isRestDay) {
        await api.disableRestDay(todayKey)
        setRestNoteDraft(null)
        toast.info('已结束今日休整', '恢复正常推进节奏')
      } else {
        await api.enableRestDay(
          todayKey,
          restNoteValue.trim() || '护眼休息，放松充电',
        )
        setRestNoteDraft(null)
        setShowOverdueInRest(false)
        toast.success('已开启今日休整模式', '逾期红字已柔和收起，安心休息吧')
      }
      reload()
    } catch {
      toast.error('休整状态更新失败', '请稍后重试')
    } finally {
      setRestBusy(false)
    }
  }

  async function saveRestNote() {
    if (restBusy || !isRestDay) return
    setRestBusy(true)
    try {
      await api.enableRestDay(todayKey, restNoteValue)
      setRestNoteDraft(null)
      toast.success('已保存休整备注')
      reload()
    } catch {
      toast.error('备注保存失败')
    } finally {
      setRestBusy(false)
    }
  }

  const candidates = useMemo(
    () => (data ? pickCandidates(data.today, data.all) : []),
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

  const focusId = nextTask?.id
  const recentDone = data
    ? data.all
        .filter((task) => task.status === 'COMPLETED' && task.completedAt)
        .sort((a, b) =>
          (b.completedAt ?? '').localeCompare(a.completedAt ?? ''),
        )
        .slice(0, 3)
    : []
  const doneGroup =
    data && data.today.completedToday.length > 0
      ? { key: 'done', title: '已完成', tasks: data.today.completedToday }
      : { key: 'recent', title: '最近完成', tasks: recentDone }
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
              tasks={data.all}
              onUpdated={setLiveBriefing}
              onStartFocus={setFocusTask}
              onTasksChanged={reload}
            />
            {nextTask ? (
              <NextUp
                task={nextTask}
                reason={reasonFor(nextTask, data.today)}
                onStart={setFocusTask}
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
                  onChanged={reload}
                  onStartFocus={setFocusTask}
                />
              ))}
            </PerspectiveList>
          </div>
          <TodayAside
            trends={data.trends}
            review={data.review}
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
          onSaved={reload}
        />
      )}
      {focusTask && (
        <FocusTimer
          tasks={
            data
              ? data.all.filter((t) => t.quadrant === focusTask.quadrant)
              : []
          }
          quadrant={{
            id: focusTask.quadrant,
            title: quadrantTitles[focusTask.quadrant],
          }}
          pinnedTaskId={focusTask.id}
          onClose={() => setFocusTask(null)}
          onCompleted={reload}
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
  onChanged: () => void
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
