import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { DotsSixVertical } from '@phosphor-icons/react'
import type { Quadrant, Task } from '../api/types'
import { Button } from './Button'
import { TaskItem } from './TaskItem'

interface SortableTaskProps {
  task: Task
  onChanged: () => void
  onEdit: (task: Task) => void
  onDelete: (task: Task) => void
  onMove: (task: Task, quadrant: Quadrant) => void
  onStartFocus?: (task: Task) => void
}

export function SortableTask({
  task,
  onChanged,
  onEdit,
  onDelete,
  onMove,
  onStartFocus,
}: SortableTaskProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    data: { task, quadrant: task.quadrant },
  })

  return (
    <div
      ref={setNodeRef}
      className={`task-with-delete sortable-task ${isDragging ? 'sortable-task--dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <Button
        ref={setActivatorNodeRef}
        variant="text"
        className="task-drag-handle"
        {...attributes}
        {...listeners}
        aria-label={`拖动 ${task.title}`}
      >
        <DotsSixVertical size={20} aria-hidden="true" />
      </Button>
      <TaskItem
        task={task}
        onChanged={onChanged}
        onEdit={onEdit}
        onMove={onMove}
        onStartFocus={onStartFocus}
      />
      <Button
        variant="text"
        className="delete-link"
        onClick={() => onDelete(task)}
        aria-label="删除任务"
      >
        删除任务
      </Button>
    </div>
  )
}
