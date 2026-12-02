import { useState } from 'react'
import { ArrowsIn, Coffee, Compass, Hourglass } from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import type { Task } from '../api/types'
import { Button } from './Button'

interface StuckPromptProps {
  task: Task
  days: number
  onChanged: () => void
  onStartFocus?: (task: Task) => void
}

type Mode = 'choice' | 'split' | 'first'

const prompts: Record<'split' | 'first', { question: string; hint: string }> = {
  split: {
    question: '只做其中一小块，先做哪一块？',
    hint: '例如：只写完第一章的三行',
  },
  first: {
    question: '如果只做 5 分钟，你会先碰什么？',
    hint: '例如：先把文件打开',
  },
}

export function StuckPrompt({
  task,
  days,
  onChanged,
  onStartFocus,
}: StuckPromptProps) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<Mode>('choice')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function close() {
    setOpen(false)
    setMode('choice')
    setValue('')
    setError(null)
  }

  async function save(text: string) {
    const trimmed = text.trim()
    if (!trimmed) {
      setError('写一句就行，哪怕三个字。')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api.updateTask(task.id, { firstStep: trimmed })
      onChanged()
      close()
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : '没存上，请重试。')
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="stuck__bar"
        onClick={() => setOpen(true)}
        aria-expanded={false}
      >
        <Hourglass size={12} aria-hidden="true" />
        躺了 {days} 天 · 是哪一步卡住了？
      </button>
    )
  }

  return (
    <div className="stuck" role="group" aria-label="卡住自诊">
      {mode === 'choice' ? (
        <>
          <p className="stuck__question">
            <Hourglass size={12} aria-hidden="true" />
            躺了 {days} 天了。挑一个最接近的。
          </p>
          <div className="stuck__options">
            <button type="button" onClick={() => setMode('split')}>
              <ArrowsIn size={13} aria-hidden="true" />
              太大了
            </button>
            {onStartFocus && (
              <button
                type="button"
                onClick={() => {
                  close()
                  onStartFocus(task)
                }}
              >
                <Coffee size={13} aria-hidden="true" />
                不想做
              </button>
            )}
            <button type="button" onClick={() => setMode('first')}>
              <Compass size={13} aria-hidden="true" />
              不知道从哪开始
            </button>
          </div>
          <button type="button" className="stuck__skip" onClick={close}>
            先不管
          </button>
        </>
      ) : (
        <>
          <label className="stuck__question" htmlFor={`stuck-${task.id}`}>
            {prompts[mode].question}
          </label>
          <input
            id={`stuck-${task.id}`}
            className="stuck__input"
            autoFocus
            maxLength={200}
            value={value}
            placeholder={prompts[mode].hint}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                save(value)
              }
              if (event.key === 'Escape') {
                event.stopPropagation()
                setMode('choice')
                setValue('')
              }
            }}
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="stuck__actions">
            <Button
              variant="primary"
              loading={busy}
              onClick={() => save(value)}
            >
              存下
            </Button>
            <Button variant="text" onClick={() => setMode('choice')}>
              返回
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
