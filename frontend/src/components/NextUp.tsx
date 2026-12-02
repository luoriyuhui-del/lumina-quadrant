import { ArrowsClockwise, Play } from '@phosphor-icons/react'
import type { Task } from '../api/types'
import { quadrantTitles } from '../app/quadrants'
import { Button } from './Button'

interface NextUpProps {
  task: Task
  reason: string
  onStart: (task: Task) => void
  onSwap?: () => void
}

export function NextUp({ task, reason, onStart, onSwap }: NextUpProps) {
  return (
    <section
      className={`next-up q-${task.quadrant}`}
      aria-labelledby="next-up-title"
    >
      <div className="next-up__head">
        <span className="next-up__eyebrow">
          下一件 · {task.quadrant} {quadrantTitles[task.quadrant]}
        </span>
        <span className="next-up__reason">{reason}</span>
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

      {(task.estimateMinutes || task.status === 'IN_PROGRESS') && (
        <div className="next-up__meta">
          {task.estimateMinutes ? `预计 ${task.estimateMinutes} 分钟` : ''}
          {task.status === 'IN_PROGRESS' ? '进行中' : ''}
        </div>
      )}

      <div className="next-up__actions">
        <Button
          variant="primary"
          className="next-up__go"
          onClick={() => onStart(task)}
        >
          <Play size={16} aria-hidden="true" />
          先做 2 分钟
        </Button>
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
