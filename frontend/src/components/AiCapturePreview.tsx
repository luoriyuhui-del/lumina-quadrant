import { useState } from 'react'
import { Check, Sparkle, X } from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import { todayInShanghai } from '../app/dates'
import type {
  CaptureParseResponse,
  CreateTaskPayload,
  ParsedTaskDraft,
  Quadrant,
} from '../api/types'
import { Button } from './Button'
import { MorphButton } from './MorphButton'

const quadrantFlags: Record<Quadrant, { important: boolean; urgent: boolean }> =
  {
    Q1: { important: true, urgent: true },
    Q2: { important: true, urgent: false },
    Q3: { important: false, urgent: true },
    Q4: { important: false, urgent: false },
  }

const quadrantOptions: { id: Quadrant; label: string }[] = [
  { id: 'Q1', label: 'Q1 重要且紧急' },
  { id: 'Q2', label: 'Q2 重要不紧急' },
  { id: 'Q3', label: 'Q3 不重要但紧急' },
  { id: 'Q4', label: 'Q4 不重要不紧急' },
]

interface EditableDraft extends ParsedTaskDraft {
  uid: string
  checked: boolean
}

export function AiCapturePreview({
  result,
  onConfirmed,
  onClose,
}: {
  result: CaptureParseResponse
  onConfirmed: (count: number, futureCount: number) => void
  onClose: () => void
}) {
  const [drafts, setDrafts] = useState<EditableDraft[]>(() =>
    result.items.map((item, idx) => ({
      ...item,
      uid: `draft-${idx}-${item.title.slice(0, 8)}`,
      checked: true,
    })),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selected = drafts.filter((item) => item.checked && item.title.trim())

  function updateDraft(uid: string, patch: Partial<EditableDraft>) {
    setDrafts((current) =>
      current.map((item) => (item.uid === uid ? { ...item, ...patch } : item)),
    )
  }

  async function confirmBatch() {
    if (selected.length === 0) {
      setError('请至少勾选一条带标题的任务。')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const payloads: CreateTaskPayload[] = selected.map((item) => ({
        title: item.title.trim(),
        notes: null,
        firstStep: item.firstStep.trim() || null,
        ...quadrantFlags[item.quadrant],
        plannedDate: item.plannedDate,
        estimateMinutes: item.estimateMinutes,
        subtasks: item.subtasks.map((title, index) => ({
          id: `ai-${Date.now()}-${index}`,
          title,
          done: false,
          order: index,
        })),
        tags: item.tags,
      }))
      await api.batchCreateTasks(payloads)
      const todayKey = todayInShanghai()
      const futureCount = payloads.filter(
        (item) => item.plannedDate && item.plannedDate > todayKey,
      ).length
      onConfirmed(payloads.length, futureCount)
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : '批量入格失败，请重试。',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <section
      className="ai-marginalia conic-glow conic-glow--ai"
      aria-label="AI 任务拆解预览"
      aria-busy={saving}
    >
      <div className="ai-marginalia__head">
        <span className="ai-marginalia__badge">
          <Sparkle size={14} aria-hidden="true" />
          {result.engineMode === 'LIVE' ? 'AI 拆解建议' : '演示引擎拆解'} · 共{' '}
          {drafts.length} 项
        </span>
        <span className="ai-marginalia__meta">
          {result.disclaimer}（{result.model}）
        </span>
      </div>

      <div className="ai-draft-list">
        {drafts.map((item) => (
          <article
            key={item.uid}
            className={`ai-draft-card${item.checked ? '' : ' is-unchecked'}`}
          >
            <div className="ai-draft-card__top">
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(event) =>
                  updateDraft(item.uid, { checked: event.target.checked })
                }
                aria-label={`勾选任务 ${item.title}`}
              />
              <input
                className="ai-draft-card__title"
                value={item.title}
                maxLength={200}
                onChange={(event) =>
                  updateDraft(item.uid, { title: event.target.value })
                }
                aria-label="编辑任务标题"
              />
            </div>

            <p className="ai-draft-card__rationale">{item.rationale}</p>

            <div className="ai-draft-card__step">
              <span aria-hidden="true">▸</span>
              <input
                value={item.firstStep}
                maxLength={200}
                onChange={(event) =>
                  updateDraft(item.uid, { firstStep: event.target.value })
                }
                placeholder="2 分钟第一步…"
                aria-label={`编辑 ${item.title} 的第一步`}
              />
            </div>

            <div className="ai-draft-card__row">
              <select
                className="ai-draft-card__select"
                value={item.quadrant}
                onChange={(event) =>
                  updateDraft(item.uid, {
                    quadrant: event.target.value as Quadrant,
                  })
                }
                aria-label={`调整 ${item.title} 的象限`}
              >
                {quadrantOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {item.plannedDate && <span>计划 {item.plannedDate}</span>}
              {item.estimateMinutes && <span>{item.estimateMinutes} 分钟</span>}
            </div>

            {item.subtasks.length > 0 && (
              <ul className="ai-draft-card__subtasks">
                {item.subtasks.map((sub, index) => (
                  <li key={`${item.uid}-sub-${index}`}>{sub}</li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="ai-marginalia__foot">
        <Button variant="text" onClick={onClose}>
          <X size={13} aria-hidden="true" />
          放弃草稿
        </Button>
        <MorphButton
          variant="primary"
          status={saving ? 'loading' : error ? 'error' : 'idle'}
          loadingLabel="正在入格…"
          onClick={confirmBatch}
        >
          <Check size={14} aria-hidden="true" />
          确认入格（{selected.length} 项）
        </MorphButton>
      </div>
    </section>
  )
}
