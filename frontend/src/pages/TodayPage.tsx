import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus } from '@phosphor-icons/react'
import { api } from '../api/client'
import type { Review, Task, TodayTasks, Trends } from '../api/types'
import { useAsyncData } from '../app/useAsyncData'
import { setAmbientTone } from '../app/ambient'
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

interface TodayBundle {
  today: TodayTasks
  all: Task[]
  trends: Trends | null
  review: Review | null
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
      const [today, all, trends, review] = await Promise.all([
        api.today(signal),
        api.tasks({}, signal),
        api.trends(7, signal).catch(() => null),
        api.review(shiftDate(todayInShanghai(), -1), signal).catch(() => null),
      ])
      return { today, all, trends, review }
    },
    [],
  )
  const { data, error, loading, reload } = useAsyncData(loader, {
    cacheKey: `today:${todayKey}`,
  })
  const [creating, setCreating] = useState(false)
  const [skipped, setSkipped] = useState<number[]>([])
  const [focusTask, setFocusTask] = useState<Task | null>(null)

  const candidates = useMemo(
    () => (data ? pickCandidates(data.today, data.all) : []),
    [data],
  )
  const nextTask =
    candidates.find((task) => !skipped.includes(task.id)) ??
    candidates[0] ??
    null

  useEffect(() => {
    setAmbientTone(focusTask?.quadrant ?? nextTask?.quadrant ?? 'neutral')
    return () => setAmbientTone('neutral')
  }, [focusTask?.quadrant, nextTask?.quadrant])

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
  const groups = data
    ? [
        {
          key: 'overdue',
          title: '逾期',
          tasks: data.today.overdue.filter((task) => task.id !== focusId),
        },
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
        title="今天，先做重要的事。"
        description="逾期、今日执行和已完成，按实际进度排列。"
        action={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus size={20} aria-hidden="true" />
            新建任务
          </Button>
        }
      />
      {loading && <LoadingState label="正在整理今日任务" />}
      {error && <ErrorState message={error} retry={reload} />}
      {data && (
        <div className="today-layout">
          <div className="today-main">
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
