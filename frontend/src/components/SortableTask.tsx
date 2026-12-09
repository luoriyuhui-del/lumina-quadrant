import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { DotsSixVertical } from '@phosphor-icons/react'
import type { Quadrant, Task } from '../api/types'
import { Button } from './Button'
import { TaskItem } from './TaskItem'

interface SortableTaskProps {
  task: Task
  onChanged: (updated?: Task) => void
  onEdit: (task: Task) => void
  onMove: (task: Task, quadrant: Quadrant) => void
  onStartFocus?: (task: Task) => void
}

export function SortableTask({
  task,
  onChanged,
  onEdit,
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
        data-cursor="drag"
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
    </div>
  )
}
