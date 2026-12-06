import {
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import { PaperPlaneTilt, PencilSimple, Sparkle } from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import { todayInShanghai } from '../app/dates'
import { toast } from '../app/toast'
import type { CaptureParseResponse, Quadrant, Task } from '../api/types'
import { Button } from './Button'
import { AiCapturePreview } from './AiCapturePreview'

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
  onCreated: (task?: Task) => void
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  const [title, setTitle] = useState('')
  const [quadrant, setQuadrant] = useState<Quadrant>(defaultQuadrant)
  const [aiMode, setAiMode] = useState(false)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [preview, setPreview] = useState<CaptureParseResponse | null>(null)

  const target = quadrants.find((item) => item.id === quadrant) ?? quadrants[1]

  async function runAiParse(value: string) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const parsed = await api.aiCaptureParse(value)
      setPreview(parsed)
      toast.ai(
        'AI 拆解完成',
        `已识别 ${parsed.items.length} 条任务建议，请确认后入格`,
      )
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : 'AI 拆解失败，请重试。',
      )
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busyRef.current) return
    const value = title.trim()
    if (!value) {
      setError('先写点什么吧，哪怕三个字。')
      inputRef?.current?.focus()
      return
    }
    if (aiMode) {
      await runAiParse(value)
      return
    }
    busyRef.current = true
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
      toast.success(`已记入 ${target.id}`, created.title)
      onCreated(created)
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : '没能记下来，请重试。',
      )
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  /** 中文 IME 守卫：组合输入期间按回车不触发误提交；Ctrl/⌘+Enter 直接触发 AI 拆解。 */
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      event.preventDefault()
      return
    }
    if (event.repeat || busyRef.current) {
      event.preventDefault()
      return
    }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      const value = title.trim()
      if (!value) {
        setError('先写点什么吧，哪怕三个字。')
        return
      }
      setAiMode(true)
      void runAiParse(value)
    }
  }

  return (
    <div className="capture-wrap">
      <form
        className={`capture${aiMode ? ' capture--ai' : ''}`}
        onSubmit={submit}
      >
        <span className="capture__icon" aria-hidden="true">
          {aiMode ? <Sparkle size={15} /> : <PencilSimple size={15} />}
        </span>
        <input
          ref={inputRef}
          className="capture__input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            aiMode
              ? '写一段自然语言待办，AI 自动拆解分象限与 2 分钟第一步…'
              : '记一笔，回车即入格…（Ctrl+Enter 直接 AI 拆解）'
          }
          aria-label={aiMode ? 'AI 自然语言拆解输入' : '快速捕捉任务'}
          autoComplete="off"
          maxLength={aiMode ? 1000 : 200}
        />
        {!aiMode && (
          <div className="capture__quads" role="group" aria-label="选择象限">
            {quadrants.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`quad-pick quad-pick--${item.id} has-tooltip ${
                  quadrant === item.id ? 'quad-pick--on' : ''
                }`}
                onClick={() => setQuadrant(item.id)}
                aria-pressed={quadrant === item.id}
                aria-label={`放入 ${item.id} ${item.label}`}
                data-tooltip={`${item.id} ${item.label}`}
                data-tooltip-pos="bottom"
              >
                {item.id}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          className={`capture__mode-toggle has-tooltip${aiMode ? ' is-active' : ''}`}
          aria-pressed={aiMode}
          onClick={() => {
            setAiMode((current) => !current)
            setError(null)
          }}
          data-tooltip="切换 AI 自动拆解分象限模式"
          data-tooltip-pos="bottom"
        >
          <Sparkle size={13} aria-hidden="true" />
          AI 拆解
        </button>
        <span className="capture__hint" aria-hidden="true">
          <kbd>N</kbd> 聚焦
        </span>
        <Button
          type="submit"
          variant="primary"
          className="capture__submit has-tooltip"
          data-tooltip={aiMode ? '执行 AI 智能拆解' : '回车直接入格（Ctrl+Enter AI 拆解）'}
          data-tooltip-pos="bottom"
          data-tooltip-align="end"
          loading={busy}
        >
          {aiMode ? (
            <Sparkle size={13} aria-hidden="true" />
          ) : (
            <PaperPlaneTilt size={13} aria-hidden="true" />
          )}
          {aiMode ? '拆解' : '记下'}
        </Button>
        {(error || notice) && (
          <p
            className={
              error
                ? 'capture__status capture__status--error'
                : 'capture__status'
            }
            role={error ? 'alert' : 'status'}
          >
            {error ?? notice}
          </p>
        )}
      </form>

      {preview && (
        <AiCapturePreview
          result={preview}
          onClose={() => setPreview(null)}
          onConfirmed={(count, futureCount) => {
            setPreview(null)
            setTitle('')
            const summary =
              futureCount > 0
                ? `已批量放入 ${count} 项（其中 ${futureCount} 项为未来排期，可在「筛选 → 清除筛选」中查看全部）`
                : `已批量放入 ${count} 项任务`
            setNotice(summary)
            window.setTimeout(() => setNotice(null), 4500)
            toast.ai('已写入四象限', summary)
            onCreated()
          }}
        />
      )}
    </div>
  )
}
