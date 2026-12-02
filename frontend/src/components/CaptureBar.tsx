import { useState, type FormEvent, type RefObject } from 'react'
import { PaperPlaneTilt, PencilSimple } from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import { todayInShanghai } from '../app/dates'
import type { Quadrant, Task } from '../api/types'
import { Button } from './Button'

const quadrants: {
  id: Quadrant
  label: string
  important: boolean
  urgent: boolean
}[] = [
  { id: 'Q1', label: '重要且紧急', important: true, urgent: true },
  { id: 'Q2', label: '重要不紧急', important: true, urgent: false },
  { id: 'Q3', label: '不重要但紧急', important: false, urgent: true },
  { id: 'Q4', label: '不重要不紧急', important: false, urgent: false },
]

export function CaptureBar({
  defaultQuadrant = 'Q2',
  onCreated,
  inputRef,
}: {
  defaultQuadrant?: Quadrant
  onCreated: (task: Task) => void
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  const [title, setTitle] = useState('')
  const [quadrant, setQuadrant] = useState<Quadrant>(defaultQuadrant)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const target = quadrants.find((item) => item.id === quadrant) ?? quadrants[1]

  async function submit(event: FormEvent) {
    event.preventDefault()
    const value = title.trim()
    if (!value) {
      setError('先写点什么吧，哪怕三个字。')
      inputRef?.current?.focus()
      return
    }
    setBusy(true)
    setError(null)
    try {
      const created = await api.createTask({
        title: value,
        notes: null,
        important: target.important,
        urgent: target.urgent,
        plannedDate: todayInShanghai(),
      })
      setTitle('')
      setNotice(`已放入「${target.label}」`)
      window.setTimeout(() => setNotice(null), 2200)
      onCreated(created)
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : '没能记下来，请重试。',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="capture" onSubmit={submit}>
      <span className="capture__icon" aria-hidden="true">
        <PencilSimple size={15} />
      </span>
      <input
        ref={inputRef}
        className="capture__input"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="记一笔，回车即入格…"
        aria-label="快速捕捉任务"
        autoComplete="off"
        maxLength={200}
      />
      <div className="capture__quads" role="group" aria-label="选择象限">
        {quadrants.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`quad-pick quad-pick--${item.id} ${
              quadrant === item.id ? 'quad-pick--on' : ''
            }`}
            onClick={() => setQuadrant(item.id)}
            aria-pressed={quadrant === item.id}
            aria-label={`放入 ${item.id} ${item.label}`}
            title={`${item.id} ${item.label}`}
          >
            {item.id}
          </button>
        ))}
      </div>
      <span className="capture__hint" aria-hidden="true">
        <kbd>N</kbd> 聚焦
      </span>
      <Button
        type="submit"
        variant="primary"
        className="capture__submit"
        loading={busy}
      >
        <PaperPlaneTilt size={13} aria-hidden="true" />
        记下
      </Button>
      {(error || notice) && (
        <p
          className={
            error ? 'capture__status capture__status--error' : 'capture__status'
          }
          role={error ? 'alert' : 'status'}
        >
          {error ?? notice}
        </p>
      )}
    </form>
  )
}
