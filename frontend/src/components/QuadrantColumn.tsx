import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { ArrowsOutSimple, Plus } from '@phosphor-icons/react'
import type { Quadrant, Task } from '../api/types'
import { Button } from './Button'
import { EmptyState } from './AsyncState'
import { SortableTask } from './SortableTask'

interface QuadrantColumnProps {
  id: Quadrant
  title: string
  detail: string
  rule?: string
  tasks: Task[]
  filtered: boolean
  onCreate: (quadrant: Quadrant) => void
  onChanged: () => void
  onEdit: (task: Task) => void
  onMove: (task: Task, quadrant: Quadrant) => void
  onStartFocus?: (task: Task) => void
  onFocus?: (quadrant: Quadrant) => void
}

/** 每个象限的空态语气。判据放在标题，余下的话写给当时的自己。 */
const emptyCopy: Record<Quadrant, { title: string; detail: string }> = {
  Q1: { title: 'Nothing on fire.', detail: '没有火要救。珍惜这种安静。' },
  Q2: {
    title: 'The good work lives here.',
    detail: '长期的东西，都长在这一格。',
  },
  Q3: { title: 'Nobody is asking yet.', detail: '暂时没人催你，先记下来。' },
  Q4: { title: 'Nothing worth deleting.', detail: '还没攒下该扔掉的东西。' },
}

export function QuadrantColumn({
  id,
  title,
  detail,
  rule,
  tasks,
  filtered,
  onCreate,
  onChanged,
  onEdit,
  onMove,
  onStartFocus,
  onFocus,
}: QuadrantColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `column-${id}`,
    data: { quadrant: id },
  })

  const empty = filtered
    ? {
        title: '这里没有匹配项。',
        detail: '换个筛选条件，或清除筛选查看全部。',
      }
    : emptyCopy[id]

  return (
    <section
      ref={setNodeRef}
      className={`quadrant quadrant--${id}${isOver ? ' quadrant--over' : ''}${tasks.length === 0 ? ' quadrant--empty' : ''}`}
      data-quadrant={id}
      aria-labelledby={`quadrant-${id}`}
    >
      <header className="quadrant__header">
        <span
          className="quadrant__code has-tooltip"
          data-tooltip={`${id} · ${detail}`}
          data-tooltip-pos="bottom"
        >
          {id}
        </span>
        <h2 id={`quadrant-${id}`}>{title}</h2>
        <div className="quadrant__header-actions">
          <span className="quadrant__count">{tasks.length} 项</span>
          {onFocus && (
            <button
              type="button"
              className="quadrant__focus has-tooltip"
              onClick={() => onFocus(id)}
              aria-label={`聚焦 ${id} ${title}`}
              data-tooltip="聚焦这一格"
              data-tooltip-pos="bottom"
            >
              <ArrowsOutSimple size={11} aria-hidden="true" />
            </button>
          )}
          <Button
            variant="primary"
            className="quadrant__create"
            onClick={() => onCreate(id)}
            aria-label={`在 ${id} 创建任务`}
          >
            <Plus size={12} aria-hidden="true" />
            创建
          </Button>
        </div>
        {rule && <p className="quadrant__rule">{rule}</p>}
      </header>
      <div className="quadrant__content">
        {tasks.length === 0 ? (
          <EmptyState title={empty.title} detail={empty.detail} />
        ) : (
          <SortableContext
            items={tasks.map((task) => task.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="task-list">
              {tasks.map((task) => (
                <SortableTask
                  key={task.id}
                  task={task}
                  onChanged={onChanged}
                  onEdit={onEdit}
                  onMove={onMove}
                  onStartFocus={onStartFocus}
                />
              ))}
            </div>
          </SortableContext>
        )}
      </div>
    </section>
  )
}
