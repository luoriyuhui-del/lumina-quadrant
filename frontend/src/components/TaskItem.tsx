import { useRef, useState } from 'react'
import { PencilSimple, Play, Stop } from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import type { Quadrant, Task, TaskStatus } from '../api/types'
import { useActionGuard } from '@/hooks/useActionGuard'
import { formatDate } from '@/lib/dates'
import { toast } from '@/stores/toast'
import { consumeFocusSessionForTask } from '@/stores/focusSession'
import { Button } from './Button'
import { StuckPrompt } from './StuckPrompt'
import { TaskElapsedBadge } from './TaskElapsedBadge'

interface TaskItemProps {
  task: Task
  onChanged: (updated?: Task) => void
  onEdit?: (task: Task) => void
  onMove?: (task: Task, quadrant: Quadrant) => void
  onStartFocus?: (task: Task) => void
}

const statusLabels: Record<TaskStatus, string> = {
  TODO: '待开始',
  IN_PROGRESS: '进行中',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}

const quadrantLabels: Record<Quadrant, string> = {
  Q1: 'Q1 重要且紧急',
  Q2: 'Q2 重要不紧急',
  Q3: 'Q3 不重要但紧急',
  Q4: 'Q4 不重要不紧急',
}

export function TaskItem({
  task,
  onChanged,
  onEdit,
  onMove,
  onStartFocus,
}: TaskItemProps) {
  const [busy, setBusy] = useState<string | null>(null)
  const busyRef = useRef(false)
  const { run: runOpenFocus } = useActionGuard(350)
  const [error, setError] = useState<string | null>(null)
  const [mountedAt] = useState(() => Date.now())
  const createdMs = task.createdAt
    ? new Date(task.createdAt).getTime()
    : Number.NaN
  const stuckDays =
    task.status === 'TODO' && Number.isFinite(createdMs)
      ? Math.max(0, Math.floor((mountedAt - createdMs) / 86_400_000))
      : 0
  const completedSubtasks = task.subtasks.filter(
    (subtask) => subtask.done,
  ).length

  async function action(
    name: 'start' | 'stop' | 'complete' | 'cancel' | 'postpone' | 'reopen',
  ) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(name)
    setError(null)
    try {
      const updated = await api.taskAction(task.id, name)
      onChanged(updated)
      if (name === 'complete') {
        const settled = consumeFocusSessionForTask(task.id)
        if (settled) {
          void api
            .recordFocusSession({ ...settled, completed: true })
            .catch(() => {
              /* 静默上报，不打断主操作 */
            })
        }
        toast.success('已完成任务', task.title, {
          action: {
            label: '撤销',
            onClick: async () => {
              const reopened = await api.taskAction(task.id, 'reopen')
              onChanged(reopened)
              toast.info('已撤销完成', task.title)
            },
          },
        })
      } else if (name === 'start') {
        if (onStartFocus) {
          onStartFocus(updated)
        } else {
          toast.info('已开始推进', task.title)
        }
      } else if (name === 'stop') {
        const settled = consumeFocusSessionForTask(task.id)
        if (settled) {
          void api
            .recordFocusSession({ ...settled, completed: false })
            .catch(() => {
              /* 静默上报，不打断主操作 */
            })
        }
        toast.info('已停止任务', `${task.title} · 已退回待开始`, {
          action: {
            label: '撤销',
            onClick: async () => {
              const restarted = await api.taskAction(task.id, 'start')
              onChanged(restarted)
              toast.info('已恢复进行中', task.title)
            },
          },
        })
      } else if (name === 'postpone') {
        toast.info('已顺延至明天', task.title)
      } else if (name === 'reopen') {
        toast.success('已重新打开', task.title)
      } else if (name === 'cancel') {
        toast.info('已取消任务', task.title, {
          action: {
            label: '撤销',
            onClick: async () => {
              const reopened = await api.taskAction(task.id, 'reopen')
              onChanged(reopened)
              toast.success('已恢复待办', task.title)
            },
          },
        })
      }
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : '操作未完成，请重试。',
      )
      if (reason instanceof ApiError && reason.status === 409) onChanged()
    } finally {
      busyRef.current = false
      setBusy(null)
    }
  }

  return (
    <article
      className={`task-row task-row--${task.status.toLowerCase().replace('_', '-')}`}
      data-status={task.status}
      aria-busy={busy !== null}
    >
      <div className="task-row__content">
        <div className="task-row__title">
          <h3>{task.title}</h3>
          {onEdit && (
            <div className="task-row__head-actions">
              <Button
                variant="text"
                className="icon-button"
                onClick={() => onEdit(task)}
                aria-label={`编辑 ${task.title}`}
              >
                <PencilSimple size={20} aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
        {task.firstStep && (
          <p className="task-row__step">
            <span aria-hidden="true">&#9656;</span>
            {task.firstStep}
          </p>
        )}
        <div className="task-row__meta">
          <span className="task-row__status">{statusLabels[task.status]}</span>
          <span>{task.quadrant}</span>
          <span>{formatDate(task.plannedDate)}</span>
          {task.estimateMinutes && <span>{task.estimateMinutes} 分钟</span>}
          {task.subtasks.length > 0 && (
            <span>
              子任务 {completedSubtasks}/{task.subtasks.length}
            </span>
          )}
          {task.dependsOn.length > 0 && (
            <span>依赖 {task.dependsOn.length} 项</span>
          )}
          {(task.postponeCount ?? 0) > 0 && (
            <span>顺延 {task.postponeCount} 次</span>
          )}
          <TaskElapsedBadge
            status={task.status}
            startedAt={task.startedAt}
            completedAt={task.completedAt}
            mode="summary"
          />
        </div>
        {task.tags.length > 0 && (
          <div className="task-row__tags" aria-label="任务标签">
            {task.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        )}
        {task.notes && <p className="task-row__notes">{task.notes}</p>}
        {task.status === 'TODO' &&
          (stuckDays >= 3 || (task.postponeCount ?? 0) >= 2) && (
            <StuckPrompt
              task={task}
              days={stuckDays}
              postponeCount={task.postponeCount ?? 0}
              onChanged={onChanged}
              onStartFocus={onStartFocus}
            />
          )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="task-row__controls">
        {onMove &&
          task.status !== 'COMPLETED' &&
          task.status !== 'CANCELLED' && (
            <div className="field task-row__move">
              <label className="visually-hidden" htmlFor={`move-${task.id}`}>
                移动 {task.title} 到象限
              </label>
              <select
                id={`move-${task.id}`}
                value={task.quadrant}
                onChange={(event) =>
                  onMove(task, event.target.value as Quadrant)
                }
              >
                {(Object.keys(quadrantLabels) as Quadrant[]).map((quadrant) => (
                  <option key={quadrant} value={quadrant}>
                    {quadrantLabels[quadrant]}
                  </option>
                ))}
              </select>
            </div>
          )}
        {(task.status === 'TODO' || task.status === 'IN_PROGRESS') && (
          <div className="task-row__actions">
            {task.status === 'TODO' ? (
              <Button
                className="has-tooltip"
                loading={busy === 'start'}
                throttleMs={onStartFocus ? 0 : undefined}
                onClick={() =>
                  onStartFocus ? onStartFocus(task) : void action('start')
                }
                data-tooltip={
                  onStartFocus ? '进入专注计时' : '开始任务并启动计时'
                }
              >
                <Play size={12} weight="fill" aria-hidden="true" />
                开始
              </Button>
            ) : (
              <span className="task-row__live-group">
                {onStartFocus ? (
                  <button
                    type="button"
                    className="task-row__live-focus has-tooltip"
                    onClick={() => void runOpenFocus(() => onStartFocus(task))}
                    aria-label={`回到专注 ${task.title}`}
                    data-tooltip="回到专注计时"
                  >
                    <TaskElapsedBadge
                      status={task.status}
                      startedAt={task.startedAt}
                      completedAt={task.completedAt}
                      mode="live"
                    />
                  </button>
                ) : (
                  <TaskElapsedBadge
                    status={task.status}
                    startedAt={task.startedAt}
                    completedAt={task.completedAt}
                    mode="live"
                  />
                )}
                <Button
                  variant="text"
                  className="task-row__stop has-tooltip"
                  loading={busy === 'stop'}
                  onClick={() => action('stop')}
                  aria-label={`停止 ${task.title}`}
                  data-tooltip="停止计时并退回待开始"
                >
                  <Stop size={11} weight="fill" aria-hidden="true" />
                  停止
                </Button>
              </span>
            )}
            <Button
              variant="primary"
              loading={busy === 'complete'}
              onClick={() => action('complete')}
            >
              完成
            </Button>
            <Button
              variant="text"
              loading={busy === 'postpone'}
              onClick={() => action('postpone')}
            >
              顺延
            </Button>
            <Button
              variant="text"
              loading={busy === 'cancel'}
              onClick={() => action('cancel')}
            >
              取消
            </Button>
          </div>
        )}
        {(task.status === 'COMPLETED' || task.status === 'CANCELLED') && (
          <div className="task-row__actions">
            <Button
              variant="text"
              loading={busy === 'reopen'}
              onClick={() => action('reopen')}
            >
              重新打开
            </Button>
          </div>
        )}
      </div>
    </article>
  )
}
