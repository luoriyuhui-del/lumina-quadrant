import { useEffect, useRef, useState } from 'react'
import { Check, Plus, Sparkle, Stop } from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import { shiftDate, todayInShanghai } from '@/lib/dates'
import { setAmbientTone } from '@/stores/ambient'
import { toast } from '@/stores/toast'
import type {
  Quadrant,
  ReviewDraftResult,
  ReviewStreamMeta,
  SuggestedActionTask,
} from '../api/types'
import { Button } from './Button'

const quadrantFlags: Record<Quadrant, { important: boolean; urgent: boolean }> =
  {
    Q1: { important: true, urgent: true },
    Q2: { important: true, urgent: false },
    Q3: { important: false, urgent: true },
    Q4: { important: false, urgent: false },
  }

interface SectionMeta {
  key: string
  label: string
}

export function AiReviewPanel({
  mode,
  date,
  sectionsMeta,
  hasExistingText,
  onApply,
}: {
  mode: 'daily' | 'weekly'
  date: string
  sectionsMeta: SectionMeta[]
  hasExistingText: boolean
  onApply: (sections: Record<string, string>, strategy: 'replace' | 'append') => void
}) {
  const [streaming, setStreaming] = useState(false)
  const [meta, setMeta] = useState<ReviewStreamMeta | null>(null)
  const [sections, setSections] = useState<Record<string, string>>({})
  const [result, setResult] = useState<ReviewDraftResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [addedTitles, setAddedTitles] = useState<string[]>([])
  const [addingTitle, setAddingTitle] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const adoptingSetRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    setAmbientTone(streaming ? 'ai' : 'neutral')
    return () => setAmbientTone('neutral')
  }, [streaming])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  async function generate() {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setStreaming(true)
    setError(null)
    setMeta(null)
    setResult(null)
    setSections({})

    const streamFn =
      mode === 'daily' ? api.streamDailyReview : api.streamWeeklyReview

    try {
      await streamFn(date, {
        signal: controller.signal,
        onMeta: (info) => setMeta(info),
        onDelta: (section, text) => {
          setSections((current) => ({
            ...current,
            [section]: (current[section] ?? '') + text,
          }))
        },
        onDone: (finalResult) => {
          setResult(finalResult)
          setSections(finalResult.sections)
          toast.ai(
            mode === 'daily' ? '今日 AI 复盘草稿已生成' : '本周 AI 复盘草稿已生成',
            '可预览并一键填入下方复盘表单',
          )
        },
      })
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : 'AI 复盘生成未完成，请重试。',
      )
    } finally {
      setStreaming(false)
    }
  }

  function stop() {
    abortRef.current?.abort()
    setStreaming(false)
  }

  async function adoptTask(task: SuggestedActionTask) {
    if (
      addedTitles.includes(task.title) ||
      adoptingSetRef.current.has(task.title)
    ) {
      return
    }
    adoptingSetRef.current.add(task.title)
    setAddingTitle(task.title)
    setError(null)
    try {
      await api.createTask({
        title: task.title,
        notes: null,
        firstStep: task.firstStep || null,
        ...quadrantFlags[task.quadrant],
        plannedDate: shiftDate(todayInShanghai(), 1),
        estimateMinutes: task.estimateMinutes,
      })
      setAddedTitles((current) => [...current, task.title])
      toast.ai('已加入明日看板', `[${task.quadrant}] ${task.title}`)
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : '加入看板失败，请重试。',
      )
    } finally {
      adoptingSetRef.current.delete(task.title)
      setAddingTitle(null)
    }
  }

  const hasDraft =
    Object.values(sections).some((value) => value.trim().length > 0) ||
    result !== null

  return (
    <section
      className={`ai-marginalia ai-review-panel${
        streaming ? ' ai-review-panel--streaming conic-glow conic-glow--ai' : ''
      }`}
      aria-label="AI 复盘草稿助手"
      aria-busy={streaming}
    >
      <div className="ai-marginalia__head">
        <div>
          <span className="ai-marginalia__badge">
            <Sparkle size={14} aria-hidden="true" />
            {meta?.engineMode === 'LIVE'
              ? 'AI 流式复盘助手'
              : 'AI 复盘助手（演示引擎）'}
          </span>
          <span className="ai-marginalia__meta">
            {' '}
            · 基于你的真实完成、逾期与专注数据生成草稿，绝不静默覆盖手写内容
          </span>
        </div>
        <div>
          {streaming ? (
            <Button variant="secondary" onClick={stop}>
              <Stop size={13} aria-hidden="true" />
              中止生成
            </Button>
          ) : (
            <Button variant="secondary" throttleMs={800} onClick={generate}>
              <Sparkle size={14} aria-hidden="true" />
              {hasDraft
                ? '重新生成草稿'
                : mode === 'daily'
                  ? 'AI 生成今日复盘草稿'
                  : 'AI 生成本周复盘草稿'}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {(streaming || hasDraft) && (
        <div className="ai-review-sections">
          {sectionsMeta.map((item) => {
            const content = sections[item.key] ?? ''
            return (
              <div key={item.key} className="ai-review-section">
                <span className="ai-review-section__label">{item.label}</span>
                <p className="ai-review-section__body">
                  {content || (streaming ? '正在整理数据…' : '暂无内容')}
                  {streaming && <span className="ai-cursor" aria-hidden="true" />}
                </p>
              </div>
            )
          })}
        </div>
      )}

      {!streaming && hasDraft && (
        <div className="ai-marginalia__foot">
          <span className="ai-marginalia__meta">
            {result ? `模型：${result.model}` : '流式草稿已就绪'}
          </span>
          <div className="stuck__actions">
            {hasExistingText && (
              <Button
                variant="secondary"
                onClick={() => {
                  onApply(sections, 'append')
                  toast.ai('已追加 AI 草稿', '保留原有内容并附于末尾')
                }}
              >
                追加到表单末尾
              </Button>
            )}
            <Button
              variant="primary"
              onClick={() => {
                onApply(sections, 'replace')
                toast.ai('已填入复盘表单', '可继续润色后点击保存复盘')
              }}
            >
              <Check size={14} aria-hidden="true" />
              {hasExistingText ? '覆盖填入表单' : '一键填入复盘表单'}
            </Button>
          </div>
        </div>
      )}

      {result && result.suggestedTasks.length > 0 && (
        <div className="ai-suggested-actions">
          <span className="ai-suggested-actions__title">
            建议加入看板的后续行动（默认安排在明天）
          </span>
          {result.suggestedTasks.map((task) => {
            const added = addedTitles.includes(task.title)
            return (
              <div key={task.title} className="ai-suggested-action">
                <div className="ai-suggested-action__info">
                  <strong>
                    [{task.quadrant}] {task.title}
                  </strong>
                  {task.firstStep && (
                    <span className="ai-suggested-action__step">
                      ▸ {task.firstStep}
                    </span>
                  )}
                </div>
                <Button
                  variant={added ? 'text' : 'secondary'}
                  disabled={added}
                  loading={addingTitle === task.title}
                  onClick={() => adoptTask(task)}
                >
                  {added ? (
                    <>
                      <Check size={13} aria-hidden="true" />
                      已加入看板
                    </>
                  ) : (
                    <>
                      <Plus size={13} aria-hidden="true" />
                      加入看板
                    </>
                  )}
                </Button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
