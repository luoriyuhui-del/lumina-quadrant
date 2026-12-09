import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash, X } from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import { normalizeTaskTitle, validateTaskTitle } from '@/lib/taskValidation'
import { toast } from '@/stores/toast'
import type {
  DuePreset,
  Quadrant,
  ReminderPreset,
  RepeatFrequency,
  Subtask,
  Task,
  TaskInput,
} from '../api/types'
import { Button } from './Button'

interface TaskDialogProps {
  open: boolean
  task: Task | null
  defaultDate?: string | null
  defaultQuadrant?: Quadrant
  tasks?: Task[]
  onClose: () => void
  onSaved: (task: Task) => void
}

const quadrantFlags: Record<Quadrant, { important: boolean; urgent: boolean }> =
  {
    Q1: { important: true, urgent: true },
    Q2: { important: true, urgent: false },
    Q3: { important: false, urgent: true },
    Q4: { important: false, urgent: false },
  }

function blankForm(defaultDate: string | null, quadrant: Quadrant): TaskInput {
  return {
    title: '',
    notes: null,
    firstStep: null,
    ...quadrantFlags[quadrant],
    plannedDate: defaultDate,
    repeat: { freq: 'never', rrule: null },
    subtasks: [],
    estimateMinutes: null,
    reminder: { preset: 'off', minutesBefore: null, notifyAt: null },
    due: {
      preset: defaultDate ? 'exact' : 'none',
      date: defaultDate,
      at: null,
    },
    tags: [],
    dependsOn: [],
  }
}

function editableForm(task: Task): TaskInput {
  return {
    title: task.title,
    notes: task.notes,
    firstStep: task.firstStep,
    important: task.important,
    urgent: task.urgent,
    plannedDate: task.plannedDate,
    repeat: { ...task.repeat },
    subtasks: task.subtasks.map((subtask) => ({ ...subtask })),
    estimateMinutes: task.estimateMinutes,
    reminder: { ...task.reminder },
    due: { ...task.due },
    tags: [...task.tags],
    dependsOn: [...task.dependsOn],
  }
}

export function TaskDialog({
  open,
  task,
  defaultDate = null,
  defaultQuadrant = 'Q2',
  tasks = [],
  onClose,
  onSaved,
}: TaskDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState<TaskInput>(() =>
    task ? editableForm(task) : blankForm(defaultDate, defaultQuadrant),
  )
  const [tagsText, setTagsText] = useState(task?.tags.join(', ') ?? '')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)

  useEffect(() => {
    if (open && !ref.current?.open) {
      ref.current?.showModal()
      titleRef.current?.focus()
    }
    if (!open && ref.current?.open) ref.current.close()
  }, [open])

  function changeQuadrant(quadrant: Quadrant) {
    setForm({ ...form, ...quadrantFlags[quadrant] })
  }

  function changeSubtask(index: number, value: Partial<Subtask>) {
    setForm({
      ...form,
      subtasks: form.subtasks.map((subtask, itemIndex) =>
        itemIndex === index ? { ...subtask, ...value } : subtask,
      ),
    })
  }

  function moveSubtask(index: number, direction: -1 | 1) {
    const target = index + direction
    if (target < 0 || target >= form.subtasks.length) return
    const subtasks = [...form.subtasks]
    ;[subtasks[index], subtasks[target]] = [subtasks[target], subtasks[index]]
    setForm({
      ...form,
      subtasks: subtasks.map((subtask, itemIndex) => ({
        ...subtask,
        order: itemIndex,
      })),
    })
  }

  function addSubtask() {
    setForm({
      ...form,
      subtasks: [
        ...form.subtasks,
        {
          id: crypto.randomUUID(),
          title: '',
          done: false,
          order: form.subtasks.length,
        },
      ],
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (savingRef.current) return
    const titleError = validateTaskTitle(form.title, {
      emptyMessage: '请输入任务标题。',
    })
    if (titleError) {
      setFieldErrors({ title: titleError })
      titleRef.current?.focus()
      return
    }
    if (form.due.preset === 'exact' && !form.due.date) {
      setFieldErrors({ due: '请选择精确截止日期。' })
      return
    }
    if (form.subtasks.some((subtask) => !subtask.title.trim())) {
      setFieldErrors({ subtasks: '子任务标题不能为空。' })
      return
    }
    savingRef.current = true
    setSaving(true)
    setError(null)
    setFieldErrors({})
    try {
      const normalizedTitle = normalizeTaskTitle(form.title)
      const input: TaskInput = {
        ...form,
        title: normalizedTitle,
        notes: form.notes?.trim() || null,
        firstStep: form.firstStep?.trim() || null,
        plannedDate: form.due.date,
        subtasks: form.subtasks.map((subtask, index) => ({
          ...subtask,
          title: subtask.title.trim(),
          order: index,
        })),
        reminder: {
          preset: form.reminder.preset,
          minutesBefore: null,
          notifyAt: null,
        },
        tags: tagsText
          .split(/[,，]/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      }
      const saved = task
        ? await api.updateTask(task.id, input)
        : await api.createTask(input)
      toast.success(task ? '已保存修改' : '任务已创建', saved.title)
      onSaved(saved)
      onClose()
    } catch (reason) {
      if (reason instanceof ApiError) {
        setError(reason.message)
        setFieldErrors(reason.details ?? {})
      } else {
        setError('保存失败，请稍后重试。')
      }
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const quadrant = (Object.keys(quadrantFlags) as Quadrant[]).find(
    (key) =>
      quadrantFlags[key].important === form.important &&
      quadrantFlags[key].urgent === form.urgent,
  )
  const dependencies = tasks.filter((candidate) => candidate.id !== task?.id)

  return (
    <dialog
      ref={ref}
      className="dialog dialog--task"
      onClose={onClose}
      onCancel={onClose}
      aria-labelledby="task-dialog-title"
    >
      <form className="task-drawer__form" onSubmit={submit} noValidate>
        <header className="task-drawer__header">
          <div>
            <h2 id="task-dialog-title">{task ? '编辑任务' : '新建任务'}</h2>
            <p>把下一步定义清楚，再放进合适的象限。</p>
          </div>
          <Button
            type="button"
            variant="text"
            className="icon-button"
            onClick={onClose}
            aria-label="关闭任务抽屉"
          >
            <X size={22} aria-hidden="true" />
          </Button>
        </header>
        <div className="task-drawer__body">
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="field">
            <label htmlFor="task-title">标题（必填）</label>
            <input
              ref={titleRef}
              id="task-title"
              name="title"
              autoComplete="off"
              maxLength={200}
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
              aria-invalid={Boolean(fieldErrors.title)}
              aria-describedby="task-title-error"
            />
            <span className="field__helper" id="task-title-error">
              {fieldErrors.title}
            </span>
          </div>
          <div className="field field--step">
            <label htmlFor="task-first-step">第一步</label>
            <input
              id="task-first-step"
              name="firstStep"
              autoComplete="off"
              maxLength={200}
              value={form.firstStep ?? ''}
              onChange={(event) =>
                setForm({ ...form, firstStep: event.target.value })
              }
              placeholder="打开那个文件 / 写下标题 / 穿上跑鞋"
            />
            <span className="field__helper">
              一个两分钟内能开始的物理动作。写不出来就空着，不扣分。
            </span>
          </div>
          <div className="field">
            <label htmlFor="task-notes">备注</label>
            <textarea
              id="task-notes"
              name="notes"
              value={form.notes ?? ''}
              onChange={(event) =>
                setForm({ ...form, notes: event.target.value })
              }
            />
            <span className="field__helper" />
          </div>
          <div className="task-drawer__grid">
            <div className="field">
              <label htmlFor="task-quadrant">象限</label>
              <select
                id="task-quadrant"
                value={quadrant}
                onChange={(event) =>
                  changeQuadrant(event.target.value as Quadrant)
                }
              >
                <option value="Q1">Q1 重要且紧急</option>
                <option value="Q2">Q2 重要不紧急</option>
                <option value="Q3">Q3 不重要但紧急</option>
                <option value="Q4">Q4 不重要不紧急</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="task-estimate">预计耗时（分钟）</label>
              <input
                id="task-estimate"
                type="number"
                min={1}
                max={1440}
                value={form.estimateMinutes ?? ''}
                onChange={(event) =>
                  setForm({
                    ...form,
                    estimateMinutes: event.target.value
                      ? Number(event.target.value)
                      : null,
                  })
                }
              />
            </div>
          </div>
          <fieldset className="drawer-section">
            <legend>时间安排</legend>
            <div className="task-drawer__grid">
              <div className="field">
                <label htmlFor="task-due-preset">截止日期</label>
                <select
                  id="task-due-preset"
                  value={form.due.preset}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      due: {
                        ...form.due,
                        preset: event.target.value as DuePreset,
                      },
                    })
                  }
                >
                  <option value="none">不安排</option>
                  <option value="today">今天</option>
                  <option value="this_week">本周日</option>
                  <option value="next_week">下周一</option>
                  <option value="exact">选择日期</option>
                </select>
              </div>
              {form.due.preset === 'exact' && (
                <div className="field">
                  <label htmlFor="task-date">精确日期</label>
                  <input
                    id="task-date"
                    type="date"
                    value={form.due.date ?? ''}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        due: { ...form.due, date: event.target.value || null },
                      })
                    }
                    aria-invalid={Boolean(fieldErrors.due)}
                  />
                </div>
              )}
              {form.due.preset !== 'none' && (
                <div className="field">
                  <label htmlFor="task-time">具体时间（可选）</label>
                  <input
                    id="task-time"
                    type="time"
                    value={form.due.at ?? ''}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        due: { ...form.due, at: event.target.value || null },
                      })
                    }
                  />
                </div>
              )}
            </div>
            {fieldErrors.due && (
              <p className="form-error" role="alert">
                {fieldErrors.due}
              </p>
            )}
            <div className="task-drawer__grid">
              <div className="field">
                <label htmlFor="task-repeat">重复</label>
                <select
                  id="task-repeat"
                  value={form.repeat.freq}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      repeat: {
                        freq: event.target.value as RepeatFrequency,
                        rrule: null,
                      },
                    })
                  }
                >
                  <option value="never">不重复</option>
                  <option value="daily">每天</option>
                  <option value="weekly">每周</option>
                  <option value="monthly">每月</option>
                </select>
                <span className="field__helper">
                  仅保存设置，暂不自动生成任务。
                </span>
              </div>
              <div className="field">
                <label htmlFor="task-reminder">提醒</label>
                <select
                  id="task-reminder"
                  value={form.reminder.preset}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      reminder: {
                        preset: event.target.value as ReminderPreset,
                        minutesBefore: null,
                        notifyAt: null,
                      },
                    })
                  }
                >
                  <option value="off">不提醒</option>
                  <option value="15m">提前 15 分钟</option>
                  <option value="30m">提前 30 分钟</option>
                  <option value="1h">提前 1 小时</option>
                  <option value="2h">提前 2 小时</option>
                  <option value="1d">提前 1 天</option>
                </select>
                <span className="field__helper">
                  仅保存设置，暂不发送通知。
                </span>
              </div>
            </div>
          </fieldset>
          <fieldset className="drawer-section">
            <legend>子任务</legend>
            <div className="subtask-list">
              {form.subtasks.map((subtask, index) => (
                <div className="subtask-row" key={subtask.id}>
                  <input
                    type="checkbox"
                    checked={subtask.done}
                    aria-label={`完成子任务 ${index + 1}`}
                    onChange={(event) =>
                      changeSubtask(index, { done: event.target.checked })
                    }
                  />
                  <input
                    className="subtask-row__title"
                    value={subtask.title}
                    aria-label={`子任务 ${index + 1} 标题`}
                    maxLength={200}
                    onChange={(event) =>
                      changeSubtask(index, { title: event.target.value })
                    }
                  />
                  <Button
                    type="button"
                    variant="text"
                    className="icon-button"
                    disabled={index === 0}
                    onClick={() => moveSubtask(index, -1)}
                    aria-label={`上移子任务 ${index + 1}`}
                  >
                    <ArrowUp size={18} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="text"
                    className="icon-button"
                    disabled={index === form.subtasks.length - 1}
                    onClick={() => moveSubtask(index, 1)}
                    aria-label={`下移子任务 ${index + 1}`}
                  >
                    <ArrowDown size={18} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="text"
                    className="icon-button"
                    onClick={() =>
                      setForm({
                        ...form,
                        subtasks: form.subtasks.filter(
                          (_, itemIndex) => itemIndex !== index,
                        ),
                      })
                    }
                    aria-label={`删除子任务 ${index + 1}`}
                  >
                    <Trash size={18} aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
            {fieldErrors.subtasks && (
              <p className="form-error" role="alert">
                {fieldErrors.subtasks}
              </p>
            )}
            <Button type="button" onClick={addSubtask}>
              <Plus size={18} aria-hidden="true" />
              添加子任务
            </Button>
          </fieldset>
          <div className="field">
            <label htmlFor="task-tags">标签</label>
            <input
              id="task-tags"
              value={tagsText}
              placeholder="用逗号分隔，最多 10 个"
              onChange={(event) => setTagsText(event.target.value)}
            />
            <span className="field__helper">例如：笔记，模板</span>
          </div>
          <fieldset className="drawer-section">
            <legend>依赖任务</legend>
            <p className="drawer-section__hint">
              仅记录关系，不会阻塞开始或完成。
            </p>
            <div className="dependency-list">
              {dependencies.length === 0 && <p>暂无可依赖的其他任务。</p>}
              {dependencies.map((candidate) => (
                <label key={candidate.id}>
                  <input
                    type="checkbox"
                    checked={form.dependsOn.includes(candidate.id)}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        dependsOn: event.target.checked
                          ? [...form.dependsOn, candidate.id]
                          : form.dependsOn.filter((id) => id !== candidate.id),
                      })
                    }
                  />
                  <span>{candidate.title}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <footer className="dialog__actions task-drawer__footer">
          <Button type="button" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {task ? '保存修改' : '创建任务'}
          </Button>
        </footer>
      </form>
    </dialog>
  )
}
