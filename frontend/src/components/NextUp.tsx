import { ArrowsClockwise, Play, Stop } from '@phosphor-icons/react'
import type { Task } from '../api/types'
import { quadrantTitles } from '@/lib/quadrants'
import { Button } from './Button'
import { TaskElapsedBadge } from './TaskElapsedBadge'

interface NextUpProps {
  task: Task
  reason: string
  onStart: (task: Task) => void | Promise<unknown>
  onStop?: (task: Task) => void | Promise<unknown>
  onSwap?: () => void
}

export function NextUp({ task, reason, onStart, onStop, onSwap }: NextUpProps) {
  const isRunning = task.status === 'IN_PROGRESS'

  return (
    <section
      className={`next-up q-${task.quadrant}`}
      aria-labelledby="next-up-title"
    >
      <div className="next-up__head">
        <span className="next-up__eyebrow">
          下一件 · {task.quadrant} {quadrantTitles[task.quadrant]}
        </span>
        <span className="next-up__reason">
          {isRunning ? '进行中' : reason}
        </span>
      </div>

      <h2 className="next-up__title" id="next-up-title">
        {task.title}
      </h2>

      {task.firstStep ? (
        <p className="next-up__step">
          <span aria-hidden="true">&#9656;</span>
          {task.firstStep}
        </p>
      ) : (
        <p className="next-up__hint">
          还没写第一步。写一个两分钟内能开始的动作，会容易得多。
        </p>
      )}

      {(task.estimateMinutes || isRunning) && (
        <div className="next-up__meta">
          {task.estimateMinutes ? `预计 ${task.estimateMinutes} 分钟` : ''}
          {isRunning && (
            <button
              type="button"
              className="task-elapsed-trigger has-tooltip"
              onClick={() => void onStart(task)}
              aria-label={`回到 ${task.title} 专注计时`}
              data-tooltip="点击回到专注模式，延续当前计时"
              data-tooltip-pos="top"
            >
              <TaskElapsedBadge
                startedAt={task.startedAt}
                completedAt={task.completedAt}
                status={task.status}
              />
            </button>
          )}
        </div>
      )}

      <div className="next-up__actions">
        <Button
          variant="primary"
          className="next-up__go"
          onClick={() => onStart(task)}
        >
          <Play size={16} aria-hidden="true" />
          {isRunning ? '回到专注' : '先做 2 分钟'}
        </Button>
        {isRunning && onStop && (
          <Button
            variant="secondary"
            onClick={() => onStop(task)}
            aria-label={`停止 ${task.title}`}
          >
            <Stop size={14} weight="fill" aria-hidden="true" />
            停止
          </Button>
        )}
        {onSwap && (
          <Button variant="text" onClick={onSwap}>
            <ArrowsClockwise size={14} aria-hidden="true" />
            换一件
          </Button>
        )}
      </div>
    </section>
  )
}
