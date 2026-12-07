import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  pointerWithin,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import {
  CalendarPlus,
  Funnel,
  Keyboard,
  Leaf,
  ListBullets,
  Plus,
  SquaresFour,
} from '@phosphor-icons/react'
import { useSearchParams } from 'react-router-dom'
import { readFocus } from '../app/focusSession'
import { todayInShanghai } from '../app/dates'
import { buildTasksIcs, downloadTextFile } from '../app/exporters'
import { api, ApiError } from '../api/client'
import type { Quadrant, Task, TaskStatus } from '../api/types'
import { useAsyncData } from '../app/useAsyncData'
import { setAmbientTone } from '../app/ambient'
import { toast } from '../app/toast'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { ErrorState, LoadingState } from '../components/AsyncState'
import { TaskDialog } from '../components/TaskDialog'
import { QuadrantColumn } from '../components/QuadrantColumn'
import { CaptureBar } from '../components/CaptureBar'
import { ShortcutHelp } from '../components/ShortcutHelp'
import { FocusTimer } from '../components/FocusTimer'
import { MagneticWrap } from '../components/MagneticWrap'
import { PerspectiveList } from '../components/PerspectiveList'
import { TaskItem } from '../components/TaskItem'

const statusRank: Record<TaskStatus, number> = {
  IN_PROGRESS: 0,
  TODO: 1,
  COMPLETED: 2,
  CANCELLED: 3,
}

const quadrants: {
  id: Quadrant
  title: string
  detail: string
  rule: string
}[] = [
  {
    id: 'Q1',
    title: '重要且紧急',
    detail: '优先处理',
    rule: 'Crises, deadlines. Handle now.',
  },
  {
    id: 'Q2',
    title: '重要不紧急',
    detail: '主动安排',
    rule: 'Strategy, growth. Protect time.',
  },
  {
    id: 'Q3',
    title: '不重要但紧急',
    detail: '控制投入',
    rule: 'Interruptions. Hand these off.',
  },
  {
    id: 'Q4',
    title: '不重要不紧急',
    detail: '重新判断',
    rule: 'Noise. Stop doing these.',
  },
]

const quadrantFlags: Record<Quadrant, { important: boolean; urgent: boolean }> =
  {
    Q1: { important: true, urgent: true },
    Q2: { important: true, urgent: false },
    Q3: { important: false, urgent: true },
    Q4: { important: false, urgent: false },
  }

const TASKS_VIEW_KEY = 'lumina-tasks-view'

function readTasksView(): 'grid' | 'list' {
  try {
    return localStorage.getItem(TASKS_VIEW_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

export function TasksPage() {
  const [params, setParams] = useSearchParams()
  const status = (params.get('status') ?? '') as TaskStatus | ''
  const rawDate = params.get('plannedDate')
  const [todayKey] = useState(() => todayInShanghai())
  // 三种日期状态：没带参数（默认看「今天及更早」）、all（不限）、具体某天（精确匹配）
  const isDefaultDate = rawDate === null
  const plannedDate = rawDate === null || rawDate === 'all' ? '' : rawDate
  const loader = useCallback(
    (signal: AbortSignal) =>
      api.tasks(
        {
          ...(status ? { status } : {}),
          // 默认视图要「今天及更早」，后端只做精确匹配，所以这边不传、交给前端放宽
          ...(plannedDate ? { plannedDate } : {}),
        },
        signal,
      ),
    [status, plannedDate],
  )
  const { data, error, loading, reload, setData } = useAsyncData(loader, {
    cacheKey: `tasks:${status || 'all'}:${plannedDate || 'default'}`,
  })
  const restLoader = useCallback(
    (signal: AbortSignal) => api.restDay(todayKey, signal).catch(() => null),
    [todayKey],
  )
  const restState = useAsyncData(restLoader, { cacheKey: `rest:${todayKey}` })
  const isRestToday = Boolean(restState.data?.active)

  function exportIcs() {
    const ics = buildTasksIcs(tasks)
    const scheduledCount = tasks.filter(
      (task) =>
        Boolean(task.plannedDate) &&
        task.status !== 'CANCELLED' &&
        task.status !== 'COMPLETED',
    ).length
    if (scheduledCount === 0) {
      toast.info('当前无可导出的待办日程', '请先为未完成任务设置计划日期')
      return
    }
    downloadTextFile(
      `lumina-tasks-${todayKey}.ics`,
      ics,
      'text/calendar;charset=utf-8',
    )
    toast.success('已导出日历文件 (.ics)', `包含 ${scheduledCount} 项待办日程`)
  }

  // 默认视图是「今天的工作台」：
  // 未完成 → 今天及更早（欠的账跑不掉）；已完成 → 只看今天的（历史成绩不占地方）
  const tasks = useMemo(() => {
    if (!data) return []
    if (!isDefaultDate) return data
    return data.filter((task) => {
      const closed = task.status === 'COMPLETED' || task.status === 'CANCELLED'
      if (!task.plannedDate) return !closed
      if (closed) return task.plannedDate === todayKey
      return task.plannedDate <= todayKey
    })
  }, [data, isDefaultDate, todayKey])
  const [dialogOpen, setDialogOpen] = useState(false)
  const [creatingQuadrant, setCreatingQuadrant] = useState<Quadrant>('Q2')
  const [selected, setSelected] = useState<Task | null>(null)
  const [moveError, setMoveError] = useState<string | null>(null)
  const [activeTask, setActiveTask] = useState<Task | null>(null)
  const [moving, setMoving] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [focused, setFocused] = useState<Quadrant | null>(null)
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(readTasksView)
  // 页面被系统回收后重新加载：把没走完的专注会话接回来（只在挂载时读一次）
  const [restored] = useState(() => readFocus())
  const [timerOpen, setTimerOpen] = useState(() =>
    Boolean(restored && restored.clock.phase !== 'idle'),
  )
  const [timerTaskId, setTimerTaskId] = useState<number | null>(
    () => restored?.taskId ?? null,
  )
  const [filtersOpen, setFiltersOpen] = useState(false)
  // 日期框默认停在今天，方便直接改；但只有你动它才会真正筛选，
  // 否则一进页面就把没有日期的任务全藏起来，容易误以为任务丢了。
  const [dateDraft, setDateDraft] = useState(() =>
    rawDate === 'all' ? '' : (rawDate ?? todayKey),
  )
  const captureRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const pinnedQuadrant = timerTaskId
      ? data?.find((item) => item.id === timerTaskId)?.quadrant
      : undefined
    const tone =
      timerOpen && pinnedQuadrant
        ? pinnedQuadrant
        : timerOpen
          ? 'focus'
          : (focused ?? 'neutral')
    setAmbientTone(tone)
    return () => setAmbientTone('neutral')
  }, [timerOpen, timerTaskId, focused, data])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const typing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)

      if (event.key === 'Escape') {
        if (timerOpen || dialogOpen) return
        setHelpOpen(false)
        setFocused(null)
        return
      }
      if (typing || event.metaKey || event.ctrlKey) return

      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault()
        setFocused((current) => (current ? null : 'Q2'))
        return
      }
      if (event.key === 'v' || event.key === 'V') {
        if (focused) return
        event.preventDefault()
        setViewMode((current) => {
          const next = current === 'grid' ? 'list' : 'grid'
          try {
            localStorage.setItem(TASKS_VIEW_KEY, next)
          } catch {
            /* ignore */
          }
          return next
        })
        return
      }
      if (event.key === '?') {
        event.preventDefault()
        setHelpOpen((open) => !open)
        return
      }
      if (event.key === 'N') {
        event.preventDefault()
        setSelected(null)
        setCreatingQuadrant('Q2')
        setDialogOpen(true)
        return
      }
      if (event.key === 'n') {
        event.preventDefault()
        captureRef.current?.focus()
        return
      }
      if (event.altKey && ['1', '2', '3', '4'].indexOf(event.key) >= 0) {
        event.preventDefault()
        const id = quadrants[Number(event.key) - 1].id
        if (focused) {
          setFocused(id)
          return
        }
        const panel = document.querySelector<HTMLElement>(
          `[data-quadrant="${id}"]`,
        )
        if (!panel) return
        panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        panel.classList.add('quadrant--pulse')
        window.setTimeout(() => panel.classList.remove('quadrant--pulse'), 800)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dialogOpen, focused, timerOpen])

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  function edit(task: Task) {
    setSelected(task)
    setDialogOpen(true)
  }
  function create(quadrant: Quadrant = 'Q2') {
    setSelected(null)
    setCreatingQuadrant(quadrant)
    setDialogOpen(true)
  }
  function filter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }
  function dragStart(event: DragStartEvent) {
    setActiveTask((event.active.data.current?.task as Task | undefined) ?? null)
  }
  function dragOver(event: DragOverEvent) {
    document.body.dataset.dragging = event.over ? 'true' : 'false'
  }
  function dragCancel() {
    setActiveTask(null)
    delete document.body.dataset.dragging
  }
  async function dragEnd(event: DragEndEvent) {
    const task = activeTask
    setActiveTask(null)
    delete document.body.dataset.dragging
    if (!task || !event.over || !data) return
    const overTask = data.find((candidate) => candidate.id === event.over?.id)
    const quadrant = (event.over.data.current?.quadrant ??
      overTask?.quadrant) as Quadrant | undefined
    if (!quadrant) return
    await moveTask(task, quadrant, overTask?.id ?? null)
  }
  async function moveTask(
    task: Task,
    quadrant: Quadrant,
    overTaskId: number | null = null,
  ) {
    if (!data || moving) return
    const previous = data
    const targetTasks = data.filter(
      (candidate) =>
        candidate.quadrant === quadrant && candidate.id !== task.id,
    )
    let beforeTaskId: number | null
    let afterTaskId: number | null = null
    if (overTaskId === null) {
      beforeTaskId = targetTasks.at(-1)?.id ?? null
    } else {
      const targetIndex = targetTasks.findIndex(
        (candidate) => candidate.id === overTaskId,
      )
      if (targetIndex < 0) return
      const sourceTasks = data.filter(
        (candidate) => candidate.quadrant === task.quadrant,
      )
      const sourceIndex = sourceTasks.findIndex(
        (candidate) => candidate.id === task.id,
      )
      const originalOverIndex = sourceTasks.findIndex(
        (candidate) => candidate.id === overTaskId,
      )
      const insertAfter =
        task.quadrant === quadrant && sourceIndex < originalOverIndex
      if (insertAfter) {
        beforeTaskId = overTaskId
        afterTaskId = targetTasks[targetIndex + 1]?.id ?? null
      } else {
        beforeTaskId = targetTasks[targetIndex - 1]?.id ?? null
        afterTaskId = overTaskId
      }
    }
    setMoveError(null)
    setMoving(true)
    setData([
      ...data.filter((candidate) => candidate.id !== task.id),
      { ...task, ...quadrantFlags[quadrant], quadrant },
    ])
    try {
      await api.moveTask(task.id, { quadrant, beforeTaskId, afterTaskId })
      if (task.quadrant !== quadrant) {
        toast.info(`已移至 ${quadrant}`, task.title)
      }
      reload()
    } catch (reason) {
      setData(previous)
      setMoveError(
        reason instanceof ApiError
          ? reason.message
          : '移动失败，已恢复原位置。',
      )
    } finally {
      setMoving(false)
    }
  }
  function switchView(next: 'grid' | 'list') {
    setViewMode(next)
    try {
      localStorage.setItem(TASKS_VIEW_KEY, next)
    } catch {
      /* ignore */
    }
  }

  function startFocusOn(task: Task) {
    setTimerTaskId(task.id)
    setTimerOpen(true)
  }

  function renderColumn(quadrantId: Quadrant) {
    const meta = quadrants.find((item) => item.id === quadrantId)
    if (!meta || !data) return null
    const isFocused = focused === meta.id
    return (
      <QuadrantColumn
        key={meta.id}
        {...meta}
        tasks={tasks
          .filter(
            (task) =>
              task.quadrant === meta.id &&
              (!isFocused ||
                task.status === 'TODO' ||
                task.status === 'IN_PROGRESS'),
          )
          .sort((a, b) => statusRank[a.status] - statusRank[b.status])}
        filtered={Boolean(status || rawDate !== null)}
        onCreate={create}
        onChanged={reload}
        onEdit={edit}
        onMove={moveTask}
        onStartFocus={startFocusOn}
        onFocus={focused ? undefined : setFocused}
      />
    )
  }

  const timerScope = timerTaskId
    ? (tasks.find((task) => task.id === timerTaskId)?.quadrant ?? focused)
    : focused
  const timerMeta = timerScope
    ? (quadrants.find((item) => item.id === timerScope) ?? null)
    : null
  const timerTasks = timerScope
    ? tasks.filter((task) => task.quadrant === timerScope)
    : []

  const focusMeta = focused
    ? (quadrants.find((item) => item.id === focused) ?? null)
    : null
  const focusTasks = focused
    ? tasks.filter((task) => task.quadrant === focused)
    : []
  const focusActive = focusTasks.filter(
    (task) => task.status === 'TODO' || task.status === 'IN_PROGRESS',
  )
  const focusEstimate = focusActive.reduce(
    (sum, task) => sum + (task.estimateMinutes ?? 0),
    0,
  )
  const focusSummary = focused
    ? focusActive.length === 0
      ? '这一格没有待做了'
      : `${focusActive.length} 件待做${focusEstimate ? ` · 预计 ${focusEstimate} 分钟` : ''}`
    : ''

  return (
    <div className="tasks-page">
      <PageHeader
        title="四象限任务看板"
        description="先记一笔，再决定它落在哪个格子。"
        action={
          <>
            {isRestToday && (
              <span
                className="rest-chip has-tooltip"
                data-tooltip="今日已开启休整模式，按自己舒服的节奏来"
                data-tooltip-pos="bottom"
              >
                <Leaf size={13} aria-hidden="true" />
                今日休整中
              </span>
            )}
            <Button
              variant="text"
              className="has-tooltip"
              onClick={exportIcs}
              data-tooltip="导出待办到系统日历（.ics）"
              data-tooltip-pos="bottom"
            >
              <CalendarPlus size={15} aria-hidden="true" />
              导出日历
            </Button>
            {!focused && (
              <div
                className={`view-switch view-switch--${viewMode}`}
                role="group"
                aria-label="切换任务视图"
              >
                <span className="view-switch__thumb" aria-hidden="true" />
                <button
                  type="button"
                  className={`view-switch__btn has-tooltip${viewMode === 'grid' ? ' is-active' : ''}`}
                  aria-pressed={viewMode === 'grid'}
                  onClick={() => switchView('grid')}
                  data-tooltip="四象限网格（快捷键 V）"
                  data-tooltip-pos="bottom"
                >
                  <span className="view-switch__label">
                    <SquaresFour size={14} aria-hidden="true" />
                    <span>网格</span>
                  </span>
                </button>
                <button
                  type="button"
                  className={`view-switch__btn has-tooltip${viewMode === 'list' ? ' is-active' : ''}`}
                  aria-pressed={viewMode === 'list'}
                  onClick={() => switchView('list')}
                  data-tooltip="优先级列表（快捷键 V）"
                  data-tooltip-pos="bottom"
                >
                  <span className="view-switch__label">
                    <ListBullets size={14} aria-hidden="true" />
                    <span>列表</span>
                  </span>
                </button>
              </div>
            )}
            <Button
              variant="text"
              className="header-shortcut"
              onClick={() => setHelpOpen(true)}
              aria-label="查看快捷键"
            >
              <Keyboard size={16} aria-hidden="true" />
              快捷键
            </Button>
            <MagneticWrap maxOffset={5}>
              <Button variant="primary" onClick={() => create()}>
                <Plus size={20} aria-hidden="true" />
                新建任务
              </Button>
            </MagneticWrap>
          </>
        }
      />
      <CaptureBar
        inputRef={captureRef}
        defaultQuadrant={focused ?? creatingQuadrant}
        onCreated={reload}
      />
      <form
        className={`filter-bar${focused ? ' filter-bar--hidden' : ''}${
          filtersOpen ? ' is-open' : ''
        }`}
        onSubmit={(event) => event.preventDefault()}
      >
        <button
          type="button"
          className="filter-bar__toggle"
          onClick={() => setFiltersOpen((open) => !open)}
          aria-expanded={filtersOpen}
        >
          <Funnel size={14} aria-hidden="true" />
          筛选
          {(status || plannedDate) && (
            <span className="filter-bar__badge">已启用</span>
          )}
        </button>
        <div className="filter-bar__fields">
          <div className="field">
            <label htmlFor="status-filter">任务状态</label>
            <select
              id="status-filter"
              value={status}
              onChange={(event) => filter('status', event.target.value)}
            >
              <option value="">全部状态</option>
              <option value="TODO">待开始</option>
              <option value="IN_PROGRESS">进行中</option>
              <option value="COMPLETED">已完成</option>
              <option value="CANCELLED">已取消</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="date-filter">计划日期</label>
            <input
              id="date-filter"
              type="date"
              value={dateDraft}
              onChange={(event) => {
                setDateDraft(event.target.value)
                filter('plannedDate', event.target.value)
              }}
            />
          </div>
          {(status || rawDate !== 'all') && (
            <Button
              onClick={() => {
                const next = new URLSearchParams()
                next.set('plannedDate', 'all')
                setParams(next)
                setDateDraft('')
              }}
            >
              清除筛选
            </Button>
          )}
        </div>
      </form>
      {moveError && (
        <p className="form-error" role="alert">
          {moveError}
        </p>
      )}
      {loading && <LoadingState label="正在读取任务" />}
      {error && <ErrorState message={error} retry={reload} />}
      {data && (
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={dragStart}
          onDragOver={dragOver}
          onDragCancel={dragCancel}
          onDragEnd={dragEnd}
        >
          {focused && focusMeta ? (
            <div className="focus-view">
              <div className="focus-bar">
                <div
                  className="focus-tabs"
                  role="tablist"
                  aria-label="切换聚焦的象限"
                >
                  {quadrants
                    .filter((item) => item.id !== focused)
                    .map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={false}
                        className={`focus-tab q-${item.id} has-tooltip`}
                        onClick={() => setFocused(item.id)}
                        data-tooltip={`切到 ${item.id} ${item.title}`}
                        data-tooltip-pos="bottom"
                      >
                        <span className="focus-tab__code">{item.id}</span>
                        <span className="focus-tab__title">{item.title}</span>
                        <span className="focus-tab__count">
                          {
                            data.filter((task) => task.quadrant === item.id)
                              .length
                          }
                        </span>
                      </button>
                    ))}
                </div>
                <div className="focus-actions">
                  <span className="focus-summary">{focusSummary}</span>
                  <Button variant="text" onClick={() => setFocused(null)}>
                    退出 <kbd>Esc</kbd>
                  </Button>
                </div>
              </div>
              {renderColumn(focused)}
            </div>
          ) : viewMode === 'grid' ? (
            <div
              key="grid-view"
              className="matrix view-stage-enter"
              role="group"
              aria-label="四象限任务看板"
            >
              <div className="matrix__corner" aria-hidden="true" />
              <div className="matrix__col" aria-hidden="true">
                紧急 · Urgent
              </div>
              <div className="matrix__col" aria-hidden="true">
                不紧急 · Not urgent
              </div>
              <div className="matrix__row" aria-hidden="true">
                重要 · Important
              </div>
              {renderColumn('Q1')}
              {renderColumn('Q2')}
              <div className="matrix__row" aria-hidden="true">
                不重要 · Not important
              </div>
              {renderColumn('Q3')}
              {renderColumn('Q4')}
            </div>
          ) : (
            <PerspectiveList
              key="list-view"
              className="priority-list view-stage-enter"
            >
              <div role="region" aria-label="四象限优先级列表">
                {quadrants.map((meta) => {
                  const items = tasks
                    .filter((task) => task.quadrant === meta.id)
                    .sort((a, b) => statusRank[a.status] - statusRank[b.status])
                  return (
                    <section
                      key={meta.id}
                      className={`priority-group priority-group--${meta.id}`}
                      aria-labelledby={`list-q-${meta.id}`}
                    >
                      <header className="priority-group__head">
                        <div className="priority-group__title">
                          <span className="quadrant__code">{meta.id}</span>
                          <h2 id={`list-q-${meta.id}`}>{meta.title}</h2>
                          <span className="quadrant__count">
                            {items.length} 项
                          </span>
                        </div>
                        <Button
                          variant="text"
                          className="quadrant__create"
                          onClick={() => create(meta.id)}
                        >
                          <Plus size={12} aria-hidden="true" />
                          添加
                        </Button>
                      </header>
                      {items.length === 0 ? (
                        <p className="priority-group__empty">
                          这一格暂时没有匹配任务。
                        </p>
                      ) : (
                        <div className="priority-group__items">
                          {items.map((task) => (
                            <div
                              key={task.id}
                              className="priority-group__row"
                              data-perspective-item=""
                            >
                              <TaskItem
                                task={task}
                                onChanged={reload}
                                onEdit={edit}
                                onMove={moveTask}
                                onStartFocus={startFocusOn}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  )
                })}
              </div>
            </PerspectiveList>
          )}
          <DragOverlay>
            {activeTask && (
              <article className="task-row task-drag-overlay">
                <h3>{activeTask.title}</h3>
              </article>
            )}
          </DragOverlay>
        </DndContext>
      )}
      {dialogOpen && (
        <TaskDialog
          open
          task={selected}
          defaultDate={todayKey}
          defaultQuadrant={creatingQuadrant}
          tasks={data ?? []}
          onClose={() => setDialogOpen(false)}
          onSaved={reload}
        />
      )}
      {timerMeta && timerOpen && data && (
        <FocusTimer
          tasks={timerTasks}
          quadrant={timerMeta}
          pinnedTaskId={timerTaskId}
          onClose={() => {
            setTimerOpen(false)
            setTimerTaskId(null)
          }}
          onCompleted={reload}
        />
      )}
      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}
