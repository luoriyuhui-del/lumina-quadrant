import { useState } from 'react'
import {
  ArrowsIn,
  Coffee,
  Compass,
  Hourglass,
  Sparkle,
} from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import type { Task, UnstuckResponse } from '../api/types'
import { useActionGuard } from '@/hooks/useActionGuard'
import { Button } from './Button'
import { ExpandableCardStack } from './ExpandableCardStack'

interface StuckPromptProps {
  task: Task
  days: number
  postponeCount?: number
  onChanged: () => void
  onStartFocus?: (task: Task) => void
}

type Mode = 'choice' | 'split' | 'first' | 'ai'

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

const strategyLabels: Record<UnstuckResponse['strategicAction'], string> = {
  KEEP: '立刻开始 2 分钟专注',
  MOVE_Q2: '挪到 Q2 重要不紧急',
  MOVE_Q4: '降级到 Q4 复判',
  POSTPONE: '顺延到明天上午',
  CANCEL: '果断取消这项任务',
}

export function StuckPrompt({
  task,
  days,
  postponeCount = 0,
  onChanged,
  onStartFocus,
}: StuckPromptProps) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<Mode>('choice')
  const [value, setValue] = useState('')
  const { busy, run: runAction } = useActionGuard(350)
  const { busy: aiLoading, run: runAiCoach } = useActionGuard(600)
  const [coach, setCoach] = useState<UnstuckResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  function close() {
    setOpen(false)
    setMode('choice')
    setValue('')
    setCoach(null)
    setError(null)
  }

  function save(text: string) {
    const trimmed = text.trim()
    if (!trimmed) {
      setError('写一句就行，哪怕三个字。')
      return Promise.resolve()
    }
    return runAction(async () => {
      setError(null)
      try {
        await api.updateTask(task.id, { firstStep: trimmed })
        onChanged()
        close()
      } catch (reason) {
        setError(
          reason instanceof ApiError ? reason.message : '没存上，请重试。',
        )
      }
    })
  }

  function askAiCoach() {
    return runAiCoach(async () => {
      setMode('ai')
      setError(null)
      try {
        const response = await api.aiUnstuckTask(task.id)
        setCoach(response)
      } catch (reason) {
        setError(
          reason instanceof ApiError ? reason.message : 'AI 拆解暂时不可用。',
        )
        setMode('choice')
      }
    })
  }

  function applySubtasks() {
    if (!coach || coach.suggestedSubtasks.length === 0) return Promise.resolve()
    return runAction(async () => {
      setError(null)
      try {
        const merged = [
          ...task.subtasks,
          ...coach.suggestedSubtasks.map((title, index) => ({
            id: `coach-${Date.now()}-${index}`,
            title,
            done: false,
            order: task.subtasks.length + index,
          })),
        ]
        await api.updateTask(task.id, { subtasks: merged })
        onChanged()
        close()
      } catch (reason) {
        setError(
          reason instanceof ApiError ? reason.message : '添加子任务失败。',
        )
      }
    })
  }

  function applyStrategy() {
    if (!coach) return Promise.resolve()
    if (coach.strategicAction === 'KEEP') {
      close()
      onStartFocus?.(task)
      return Promise.resolve()
    }
    return runAction(async () => {
      setError(null)
      try {
        if (coach.strategicAction === 'MOVE_Q2') {
          await api.updateTask(task.id, { important: true, urgent: false })
        } else if (coach.strategicAction === 'MOVE_Q4') {
          await api.updateTask(task.id, { important: false, urgent: false })
        } else if (coach.strategicAction === 'POSTPONE') {
          await api.taskAction(task.id, 'postpone')
        } else if (coach.strategicAction === 'CANCEL') {
          await api.taskAction(task.id, 'cancel')
        }
        onChanged()
        close()
      } catch (reason) {
        setError(reason instanceof ApiError ? reason.message : '执行失败。')
      }
    })
  }

  const triggerText =
    days >= 3 && postponeCount >= 2
      ? `躺了 ${days} 天 · 顺延 ${postponeCount} 次 · 卡在哪一步了？`
      : postponeCount >= 2
        ? `已顺延 ${postponeCount} 次 · 是不是太大了？`
        : `躺了 ${days} 天 · 是哪一步卡住了？`

  if (!open) {
    return (
      <button
        type="button"
        className="stuck__bar"
        onClick={() => setOpen(true)}
        aria-expanded={false}
      >
        <Hourglass size={12} aria-hidden="true" />
        {triggerText}
      </button>
    )
  }

  return (
    <div className="stuck" role="group" aria-label="卡住自诊与 AI 拆解">
      {mode === 'choice' && (
        <>
          <p className="stuck__question">
            <Hourglass size={12} aria-hidden="true" />
            {triggerText} 挑一个最接近的，或请 AI 帮拆。
          </p>
          <div className="stuck__options">
            <button
              type="button"
              className="stuck__ai-btn"
              disabled={aiLoading}
              aria-busy={aiLoading || undefined}
              onClick={() => void askAiCoach()}
            >
              <Sparkle size={13} aria-hidden="true" />
              AI 帮我拆解
            </button>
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
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="stuck__skip" onClick={close}>
            先不管
          </button>
        </>
      )}

      {(mode === 'split' || mode === 'first') && (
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
                if (
                  event.nativeEvent.isComposing ||
                  event.keyCode === 229 ||
                  event.repeat
                ) {
                  return
                }
                void save(value)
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

      {mode === 'ai' && (
        <div className="stuck-coach" aria-busy={aiLoading || busy}>
          <div className="ai-marginalia__head">
            <span className="ai-marginalia__badge">
              <Sparkle size={13} aria-hidden="true" />
              {coach?.engineMode === 'LIVE' ? 'AI 拆解教练' : '演示引擎教练'}
            </span>
            <Button variant="text" onClick={() => setMode('choice')}>
              返回
            </Button>
          </div>
          {aiLoading && (
            <p className="ai-marginalia__meta" role="status">
              正在分析卡点并生成 2 分钟微步骤…
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {coach && !aiLoading && (
            <>
              <p className="stuck-coach__diagnosis">{coach.diagnosis}</p>
              <ExpandableCardStack
                title="AI 拆解的 2 分钟微步骤"
                defaultExpanded={false}
                items={coach.microSteps.map((step, index) => ({
                  id: `micro-${index}`,
                  content: (
                    <button
                      type="button"
                      className="stuck-coach__step-btn"
                      disabled={busy}
                      aria-busy={busy || undefined}
                      onClick={() => void save(step)}
                    >
                      <span>▸ {step}</span>
                      <span className="stuck-coach__step-cta">设为第一步</span>
                    </button>
                  ),
                }))}
              />
              {coach.suggestedSubtasks.length > 0 && (
                <div className="stuck__actions">
                  <Button
                    variant="secondary"
                    loading={busy}
                    onClick={applySubtasks}
                  >
                    一键加入 {coach.suggestedSubtasks.length} 条子任务
                  </Button>
                </div>
              )}
              <div className="stuck-coach__strategy">
                <span>{coach.strategicReason}</span>
                {(coach.strategicAction !== 'KEEP' || onStartFocus) && (
                  <Button
                    variant="primary"
                    loading={busy}
                    onClick={applyStrategy}
                  >
                    {strategyLabels[coach.strategicAction]}
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
