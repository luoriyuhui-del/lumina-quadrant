import { useState } from 'react'
import {
  ArrowClockwise,
  CaretDown,
  CaretUp,
  Check,
  Clock,
  Sparkle,
} from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import type { MorningBriefing, MorningDeferItem, Task } from '../api/types'
import { useActionGuard, useKeyedActionGuard } from '@/hooks/useActionGuard'
import { toast } from '@/stores/toast'
import { Button } from './Button'

const TIER_LABELS: Record<string, string> = {
  REST_DAY: '休整模式',
  QUIET_YESTERDAY: '轻盈重启',
  ACTIVE_RHYTHM: '晨间减法',
}

export function MorningBriefingCard({
  date,
  briefing,
  tasks,
  onUpdated,
  onStartFocus,
  onTasksChanged,
}: {
  date: string
  briefing: MorningBriefing | null
  tasks: Task[]
  onUpdated: (next: MorningBriefing) => void
  onStartFocus: (task: Task) => void
  onTasksChanged: (updated?: Task) => void
}) {
  const { busy, run: runGenerate } = useActionGuard(500)
  const { isBusy: isDeferBusy, runKeyed: runDefer } =
    useKeyedActionGuard<number>(400)
  const { run: runFocus } = useActionGuard(350)
  const [collapsed, setCollapsed] = useState(false)
  const [deferredIds, setDeferredIds] = useState<number[]>([])
  const [error, setError] = useState<string | null>(null)

  const hasBriefing = Boolean(briefing?.exists)

  function generate(forceRefresh: boolean) {
    return runGenerate(async () => {
      setError(null)
      try {
        const next = await api.generateMorningBriefing(date, forceRefresh)
        onUpdated(next)
        setCollapsed(false)
        setDeferredIds([])
        toast.ai(
          forceRefresh ? '晨间简报已更新' : '晨间简报已生成',
          next.headline ?? undefined,
        )
      } catch (reason) {
        const message =
          reason instanceof ApiError
            ? reason.message
            : '生成简报失败，请重试。'
        setError(message)
        toast.error('简报生成失败', message)
      }
    })
  }

  function executeDefer(item: MorningDeferItem) {
    if (deferredIds.includes(item.taskId)) return
    return runDefer(item.taskId, async () => {
      try {
        let updated: Task
        if (item.action === 'MOVE_Q4') {
          updated = await api.updateTask(item.taskId, {
            important: false,
            urgent: false,
          })
          toast.success('已移入 Q4 减负', item.title)
        } else {
          updated = await api.taskAction(item.taskId, 'postpone')
          toast.success('已顺延至明天', item.title)
        }
        setDeferredIds((current) => [...current, item.taskId])
        onTasksChanged(updated)
      } catch (reason) {
        toast.error(
          '减负操作失败',
          reason instanceof ApiError ? reason.message : '请稍后重试',
        )
      }
    })
  }

  if (!hasBriefing) {
    return (
      <section className="briefing-strip" aria-label="AI 晨间减法简报">
        <div className="briefing-strip__left">
          <Sparkle size={15} className="briefing-strip__icon" aria-hidden="true" />
          <span className="briefing-strip__title">AI 晨间减法简报</span>
          <span className="briefing-strip__hint">挑出今日 ≤ 3 件重点，替你做减法</span>
        </div>
        <Button
          variant="secondary"
          className="briefing-strip__btn"
          loading={busy}
          onClick={() => generate(false)}
        >
          <Sparkle size={13} aria-hidden="true" />
          生成简报
        </Button>
        {error && (
          <p className="briefing-error" role="alert">
            {error}
          </p>
        )}
      </section>
    )
  }

  const tierLabel = TIER_LABELS[briefing?.tier ?? 'ACTIVE_RHYTHM'] ?? '晨间减法'
  const focusItems = briefing?.focusItems ?? []
  const deferItems = briefing?.deferItems ?? []

  return (
    <section
      className={`briefing-card briefing-card--${(briefing?.tier ?? 'ACTIVE_RHYTHM').toLowerCase()}`}
      aria-label="AI 晨间减法简报"
    >
      <div className="briefing-card__head">
        <div className="briefing-card__title-row">
          <span className="briefing-tier">
            <Sparkle size={12} aria-hidden="true" />
            {tierLabel}
          </span>
          {briefing?.yesterdaySummary && (
            <span className="briefing-yesterday">{briefing.yesterdaySummary}</span>
          )}
        </div>
        <div className="briefing-card__actions">
          <button
            type="button"
            className="briefing-icon-btn has-tooltip"
            disabled={busy}
            aria-label="重新生成晨间简报"
            data-tooltip="重新生成"
            data-tooltip-pos="bottom"
            onClick={() => generate(true)}
          >
            <ArrowClockwise
              size={14}
              className={busy ? 'is-spinning' : undefined}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            className="briefing-icon-btn has-tooltip"
            aria-label={collapsed ? '展开简报' : '收起简报'}
            data-tooltip={collapsed ? '展开' : '收起'}
            data-tooltip-pos="bottom"
            data-tooltip-align="end"
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? (
              <CaretDown size={14} aria-hidden="true" />
            ) : (
              <CaretUp size={14} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <p className="briefing-card__headline">{briefing?.headline}</p>

      {!collapsed && (focusItems.length > 0 || deferItems.length > 0) && (
        <div className="briefing-card__body">
          {focusItems.length > 0 && (
            <div className="briefing-group">
              <div className="briefing-group__label">今日聚焦</div>
              <div className="briefing-list">
                {focusItems.map((item) => {
                  const matchedTask = tasks.find((t) => t.id === item.taskId)
                  return (
                    <div key={item.taskId} className="briefing-row">
                      <span
                        className={`briefing-q briefing-q--${item.quadrant}`}
                      >
                        {item.quadrant}
                      </span>
                      <div className="briefing-row__text">
                        <span className="briefing-row__title">{item.title}</span>
                        <span className="briefing-row__reason">{item.reason}</span>
                      </div>
                      {matchedTask &&
                        (matchedTask.status === 'TODO' ||
                          matchedTask.status === 'IN_PROGRESS') && (
                          <button
                            type="button"
                            className="briefing-action-btn"
                            onClick={() => void runFocus(() => onStartFocus(matchedTask))}
                          >
                            <Clock size={12} aria-hidden="true" />
                            专注
                          </button>
                        )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {deferItems.length > 0 && (
            <div className="briefing-group briefing-group--defer">
              <div className="briefing-group__label">建议减负</div>
              <div className="briefing-list">
                {deferItems.map((item) => {
                  const done = deferredIds.includes(item.taskId)
                  return (
                    <div key={item.taskId} className="briefing-row">
                      <span
                        className={`briefing-q briefing-q--${item.quadrant}`}
                      >
                        {item.quadrant}
                      </span>
                      <div className="briefing-row__text">
                        <span className="briefing-row__title">{item.title}</span>
                        <span className="briefing-row__reason">{item.reason}</span>
                      </div>
                      <button
                        type="button"
                        className={`briefing-defer-btn${done ? ' is-done' : ''}`}
                        disabled={done || isDeferBusy(item.taskId)}
                        aria-busy={isDeferBusy(item.taskId) || undefined}
                        onClick={() => void executeDefer(item)}
                      >
                        {done ? (
                          <>
                            <Check size={12} aria-hidden="true" />
                            已减负
                          </>
                        ) : item.action === 'MOVE_Q4' ? (
                          '移入 Q4'
                        ) : (
                          '顺延明天'
                        )}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="briefing-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
