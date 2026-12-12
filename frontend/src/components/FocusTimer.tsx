import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Pause, Play, SkipForward, X } from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import type { Quadrant, Task } from '../api/types'
import {
  clearFocus,
  readFocus,
  saveFocus,
  setFocusMinimized,
  type FocusClock,
} from '@/stores/focusSession'
import { Button } from './Button'
import { ConfirmDialog } from './ConfirmDialog'
import { EyeCareNotice } from './EyeCareNotice'
import { MagneticWrap } from './MagneticWrap'
import { RotaryDial } from './RotaryDial'
import { toast } from '@/stores/toast'

/** 启动档：只要求两分钟，低到拒绝它比答应它还费劲。 */
const WARMUP_SECONDS = 2 * 60
const FOCUS_SECONDS = 25 * 60
const LONG_SECONDS = 45 * 60

type Kind = FocusClock['kind']

const INITIAL: FocusClock = {
  endAt: null,
  remaining: WARMUP_SECONDS,
  total: WARMUP_SECONDS,
  kind: 'warmup',
  phase: 'idle',
  mode: 'countdown',
  startedAtMs: null,
}

/** 已有 IN_PROGRESS 任务在无本地专注会话时，超过该阈值即直接续接原计时而非重选旋钮 */
const RESUME_ELAPSED_THRESHOLD_SECONDS = 5

function format(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** 用截止时间反算剩余秒数：后台标签被冻结时也能算准。 */
function remainingOf(endAt: number) {
  return Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
}

function elapsedOf(startedAtMs: number) {
  return Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000))
}

function restore(
  pinnedTaskId: number | null,
  initialTask: Task | null,
): FocusClock {
  const saved = readFocus()
  if (
    saved &&
    saved.clock.phase !== 'idle' &&
    (pinnedTaskId === null || saved.taskId === pinnedTaskId)
  ) {
    const clock = saved.clock
    if (clock.mode === 'countup') {
      if (clock.phase === 'running' && clock.startedAtMs) {
        const elapsed = elapsedOf(clock.startedAtMs)
        return { ...clock, remaining: elapsed, total: elapsed }
      }
      return clock
    }
    if (clock.phase === 'running' && clock.endAt) {
      const remaining = remainingOf(clock.endAt)
      if (remaining <= 0) {
        return { ...clock, remaining: 0, endAt: null, phase: 'ask' }
      }
      return { ...clock, remaining }
    }
    return clock
  }

  // 若任务已在运行中且已计时超过阈值（如刷新后点卡片蓝色计时胶囊回来），按原 startedAt 续接时间不重计
  if (
    initialTask &&
    initialTask.status === 'IN_PROGRESS' &&
    initialTask.startedAt
  ) {
    const parsedStart = Date.parse(initialTask.startedAt)
    if (!Number.isNaN(parsedStart)) {
      const elapsed = elapsedOf(parsedStart)
      if (elapsed >= RESUME_ELAPSED_THRESHOLD_SECONDS) {
        return {
          endAt: null,
          remaining: elapsed,
          total: elapsed,
          kind: 'focus',
          phase: 'running',
          mode: 'countup',
          startedAtMs: parsedStart,
        }
      }
    }
  }

  return INITIAL
}

export function FocusTimer({
  tasks,
  quadrant,
  pinnedTaskId = null,
  onClose,
  onReturnToBoard,
  onCompleted,
}: {
  tasks: Task[]
  quadrant: { id: Quadrant; title: string }
  /** 从任务卡的「专注」进来时，把这件排到最前面。 */
  pinnedTaskId?: number | null
  onClose: () => void
  /** 点击「回到看板」时跳转到四象限任务看板（保留专注计时进度） */
  onReturnToBoard?: () => void
  onCompleted: (completedTask?: Task) => void
}) {
  const [doneIds, setDoneIds] = useState<number[]>([])
  const [skipped, setSkipped] = useState<number[]>([])
  const ordered =
    pinnedTaskId === null
      ? tasks
      : [
          ...tasks.filter((task) => task.id === pinnedTaskId),
          ...tasks.filter((task) => task.id !== pinnedTaskId),
        ]
  const open = ordered.filter(
    (task) => task.status !== 'COMPLETED' && task.status !== 'CANCELLED',
  )
  const pool = open.filter(
    (task) => !doneIds.includes(task.id) && !skipped.includes(task.id),
  )
  const fallback = open.filter((task) => !doneIds.includes(task.id))
  const task = pool[0] ?? fallback[0] ?? null

  const [clock, setClock] = useState<FocusClock>(() =>
    restore(pinnedTaskId, task),
  )
  const [dialMinutes, setDialMinutes] = useState(2)
  const sessionLoggedRef = useRef(false)
  const startedIdsRef = useRef<Set<number>>(new Set())
  const pendingStartRef = useRef<Promise<void> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmKind, setConfirmKind] = useState<
    'complete' | 'stop' | 'skip' | null
  >(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  /** 回到看板：标记当前会话为已最小化，跳转到任务看板页并保留计时进度，点胶囊即可无缝续接 */
  function minimizeToBoard() {
    setConfirmKind(null)
    if (task && clock.phase !== 'idle') {
      saveFocus({
        taskId: task.id,
        quadrant: quadrant.id,
        clock,
        savedAt: Date.now(),
        minimized: true,
      })
    } else {
      setFocusMinimized(true)
    }
    if (onReturnToBoard) {
      onReturnToBoard()
    } else {
      onClose()
    }
  }

  function closeImmediately() {
    setConfirmKind(null)
    clearFocus()
    onClose()
  }

  function requestClose() {
    if (clock.phase === 'running' || clock.phase === 'paused') {
      setConfirmKind('stop')
      return
    }
    closeImmediately()
  }

  function requestComplete() {
    if (!task || busy) return
    setConfirmKind('complete')
  }

  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    const root = document.getElementById('root')
    const prevAriaHidden = root?.getAttribute('aria-hidden') ?? null
    const prevInert = root?.hasAttribute('inert') ?? false
    if (root && !root.contains(overlayRef.current)) {
      root.setAttribute('aria-hidden', 'true')
      root.setAttribute('inert', '')
    }
    const container = overlayRef.current
    if (container && !container.contains(document.activeElement)) {
      const firstFocusable = container.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      ;(firstFocusable ?? container).focus()
    }
    return () => {
      if (root) {
        if (prevAriaHidden === null) root.removeAttribute('aria-hidden')
        else root.setAttribute('aria-hidden', prevAriaHidden)
        if (!prevInert) root.removeAttribute('inert')
      }
      const target = previousFocusRef.current
      if (target && target.isConnected) {
        target.focus()
      }
    }
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Tab' && !confirmKind) {
        const container = overlayRef.current
        if (!container) return
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((node) => !node.closest('dialog:not([open])'))
        if (focusables.length === 0) {
          event.preventDefault()
          container.focus()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        const active = document.activeElement as HTMLElement | null
        if (event.shiftKey) {
          if (!active || !container.contains(active) || active === first) {
            event.preventDefault()
            last.focus()
          }
        } else if (!active || !container.contains(active) || active === last) {
          event.preventDefault()
          first.focus()
        }
        return
      }
      if (event.key !== 'Escape') return
      event.stopPropagation()
      if (confirmKind) {
        setConfirmKind(null)
        return
      }
      if (clock.phase === 'running' || clock.phase === 'paused') {
        setConfirmKind('stop')
        return
      }
      clearFocus()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose, clock.phase, confirmKind])

  useEffect(() => {
    if (clock.phase !== 'running') return
    if (clock.mode === 'countup') {
      if (!clock.startedAtMs) return
      const sync = () => {
        setClock((current) => {
          if (
            current.phase !== 'running' ||
            current.mode !== 'countup' ||
            !current.startedAtMs
          ) {
            return current
          }
          const elapsed = elapsedOf(current.startedAtMs)
          return elapsed === current.remaining
            ? current
            : { ...current, remaining: elapsed, total: elapsed }
        })
      }
      const timer = window.setInterval(sync, 250)
      const onVisibilityChange = () => {
        if (document.visibilityState === 'visible') sync()
      }
      document.addEventListener('visibilitychange', onVisibilityChange)
      window.addEventListener('focus', sync)
      return () => {
        window.clearInterval(timer)
        document.removeEventListener('visibilitychange', onVisibilityChange)
        window.removeEventListener('focus', sync)
      }
    }
    if (!clock.endAt) return
    const sync = () => {
      setClock((current) => {
        if (current.phase !== 'running' || !current.endAt) return current
        const remaining = remainingOf(current.endAt)
        if (remaining <= 0) {
          return { ...current, remaining: 0, endAt: null, phase: 'ask' }
        }
        return remaining === current.remaining
          ? current
          : { ...current, remaining }
      })
    }
    const timer = window.setInterval(sync, 250)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') sync()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', sync)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', sync)
    }
  }, [clock.phase, clock.endAt, clock.mode, clock.startedAtMs])

  useEffect(() => {
    if (!task || clock.phase === 'idle') return
    saveFocus({
      taskId: task.id,
      quadrant: quadrant.id,
      clock,
      savedAt: Date.now(),
      minimized: false,
    })
  }, [clock, task, quadrant.id])

  function persistSession(actualSeconds: number, completed: boolean) {
    if (sessionLoggedRef.current || actualSeconds < 30 || !task) return
    sessionLoggedRef.current = true
    const mode =
      clock.kind === 'warmup'
        ? 'warmup'
        : clock.total >= LONG_SECONDS
          ? 'long'
          : 'focus'
    void api
      .recordFocusSession({
        taskId: task.id,
        mode,
        plannedSeconds: clock.total,
        actualSeconds,
        completed,
      })
      .catch(() => {
        /* 静默上报，不打断专注体验 */
      })
  }

  useEffect(() => {
    if (clock.phase === 'ask') {
      persistSession(clock.total, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock.phase])

  function start(seconds: number, kind: Kind) {
    sessionLoggedRef.current = false
    setError(null)
    setClock({
      endAt: Date.now() + seconds * 1000,
      remaining: seconds,
      total: seconds,
      kind,
      phase: 'running',
      mode: 'countdown',
      startedAtMs: null,
    })
    if (task && task.status === 'TODO' && !startedIdsRef.current.has(task.id)) {
      const startingId = task.id
      const promise = api
        .taskAction(startingId, 'start')
        .then((started) => {
          startedIdsRef.current.add(startingId)
          onCompleted(started)
        })
        .catch((reason) => {
          setError(
            reason instanceof ApiError
              ? reason.message
              : '未能同步任务进行中状态，请稍后重试。',
          )
        })
        .finally(() => {
          if (pendingStartRef.current === promise) {
            pendingStartRef.current = null
          }
        })
      pendingStartRef.current = promise
    }
  }

  function pause() {
    setClock((current) => {
      if (current.mode === 'countup') {
        const elapsed =
          current.phase === 'running' && current.startedAtMs
            ? elapsedOf(current.startedAtMs)
            : current.remaining
        return {
          ...current,
          remaining: elapsed,
          total: elapsed,
          startedAtMs: null,
          phase: 'paused',
        }
      }
      const remaining =
        current.phase === 'running' && current.endAt
          ? remainingOf(current.endAt)
          : current.remaining
      if (remaining <= 0) {
        return { ...current, remaining: 0, endAt: null, phase: 'ask' }
      }
      return { ...current, remaining, endAt: null, phase: 'paused' }
    })
  }

  function resume() {
    setClock((current) => {
      if (current.mode === 'countup') {
        return {
          ...current,
          startedAtMs: Date.now() - current.remaining * 1000,
          phase: 'running',
        }
      }
      return {
        ...current,
        endAt: Date.now() + current.remaining * 1000,
        phase: 'running',
      }
    })
  }

  function reset() {
    clearFocus()
    setClock(INITIAL)
  }

  function getLiveElapsedSeconds(current: FocusClock): number {
    if (current.phase === 'idle') return 0
    if (current.mode === 'countup') {
      return current.phase === 'running' && current.startedAtMs
        ? elapsedOf(current.startedAtMs)
        : current.remaining
    }
    const liveRem =
      current.phase === 'running' && current.endAt
        ? remainingOf(current.endAt)
        : current.remaining
    return Math.max(0, current.total - liveRem)
  }

  async function complete() {
    if (!task || busy) return
    setBusy(true)
    setError(null)
    try {
      if (pendingStartRef.current) {
        await pendingStartRef.current
      }
      const elapsed = getLiveElapsedSeconds(clock)
      if (clock.phase !== 'idle' && elapsed >= 30) {
        persistSession(elapsed, true)
      }
      const updated = await api.taskAction(task.id, 'complete')
      startedIdsRef.current.delete(task.id)
      setConfirmKind(null)
      setDoneIds((current) => [...current, task.id])
      setSkipped([])
      reset()
      onCompleted(updated)
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : '没能标记完成，请重试。',
      )
    } finally {
      setBusy(false)
    }
  }

  function requestSkip() {
    if (!task || busy) return
    if (
      clock.phase === 'running' ||
      clock.phase === 'paused' ||
      task.status === 'IN_PROGRESS' ||
      startedIdsRef.current.has(task.id)
    ) {
      setConfirmKind('skip')
      return
    }
    setSkipped((current) => [...current, task.id])
    reset()
  }

  async function confirmSkip() {
    if (!task || busy) return
    setBusy(true)
    setError(null)
    try {
      if (pendingStartRef.current) {
        await pendingStartRef.current
      }
      const elapsed = getLiveElapsedSeconds(clock)
      if (clock.phase !== 'idle' && elapsed >= 30) {
        persistSession(elapsed, false)
      }
      if (task.status === 'IN_PROGRESS' || startedIdsRef.current.has(task.id)) {
        const stopped = await api.taskAction(task.id, 'stop')
        startedIdsRef.current.delete(task.id)
        onCompleted(stopped)
        toast.info('已停止当前任务', `「${task.title}」已暂停计时并退回待开始`)
      }
      setConfirmKind(null)
      setSkipped((current) => [...current, task.id])
      reset()
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : '没能停止当前任务，请重试。',
      )
    } finally {
      setBusy(false)
    }
  }

  async function confirmStopAndClose() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (pendingStartRef.current) {
        await pendingStartRef.current
      }
      const elapsed = getLiveElapsedSeconds(clock)
      if (elapsed >= 30) {
        persistSession(elapsed, false)
      }
      if (
        task &&
        (task.status === 'IN_PROGRESS' || startedIdsRef.current.has(task.id))
      ) {
        const stopped = await api.taskAction(task.id, 'stop')
        startedIdsRef.current.delete(task.id)
        onCompleted(stopped)
      }
      closeImmediately()
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : '没能停止当前任务，请重试。',
      )
    } finally {
      setBusy(false)
    }
  }

  const isCountup = clock.mode === 'countup'
  const progress = isCountup
    ? 100
    : Math.round(((clock.total - clock.remaining) / Math.max(1, clock.total)) * 100)
  const ticking = clock.phase === 'running' || clock.phase === 'paused'

  const elapsedSeconds = getLiveElapsedSeconds(clock)
  const elapsedMinutes = Math.floor(elapsedSeconds / 60)
  const elapsedRemainder = elapsedSeconds % 60
  const elapsedLabel =
    elapsedSeconds > 0
      ? elapsedMinutes > 0
        ? `${elapsedMinutes} 分 ${elapsedRemainder} 秒`
        : `${elapsedRemainder} 秒`
      : '刚开始'

  const overlay = (
    <div
      ref={overlayRef}
      tabIndex={-1}
      className={`focus-timer q-${quadrant.id}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="focus-timer-title"
    >
      <p className="focus-timer__eyebrow">
        {quadrant.id} · {quadrant.title} · 只做这一件
      </p>

      {task ? (
        <>
          <h2 className="focus-timer__title" id="focus-timer-title">
            {task.title}
          </h2>
          <p className="focus-timer__meta">
            {task.estimateMinutes ? `预计 ${task.estimateMinutes} 分钟 · ` : ''}
            {fallback.length} 件待做
          </p>

          {clock.phase === 'idle' && (
            <>
              <button
                type="button"
                className="focus-timer__close"
                onClick={closeImmediately}
                aria-label="退出专注"
              >
                <X size={16} aria-hidden="true" />
              </button>
              <RotaryDial
                value={dialMinutes}
                min={2}
                max={90}
                label="旋转调节专注分钟数"
                onChange={setDialMinutes}
              />
              <p className="focus-timer__lead">
                {dialMinutes <= 5
                  ? '两分钟。坐下、打开文件、写第一行，就这么多。'
                  : `旋转表盘微调，给这件事一段专属的 ${dialMinutes} 分钟。`}
              </p>
              <div className="focus-timer__controls">
                <MagneticWrap maxOffset={5}>
                  <Button
                    variant="primary"
                    className="focus-timer__go"
                    onClick={() =>
                      start(
                        dialMinutes * 60,
                        dialMinutes <= 5 ? 'warmup' : 'focus',
                      )
                    }
                    autoFocus
                  >
                    <Play size={17} aria-hidden="true" />
                    {dialMinutes === 2
                      ? '先做 2 分钟'
                      : `开始 ${dialMinutes} 分钟专注`}
                  </Button>
                </MagneticWrap>
              </div>
              <div className="focus-timer__presets">
                <span>快捷档位</span>
                <button
                  type="button"
                  onClick={() => setDialMinutes(2)}
                >
                  2 分钟
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => setDialMinutes(25)}
                >
                  25 分钟
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => setDialMinutes(45)}
                >
                  45 分钟
                </button>
              </div>
            </>
          )}

          {ticking && (
            <>
              <div
                className={`focus-timer__clock${
                  clock.phase === 'running'
                    ? ' focus-timer__clock--running conic-glow conic-glow--focus'
                    : ''
                }`}
                aria-live="off"
              >
                {format(clock.remaining)}
              </div>
              <div className="focus-timer__bar" aria-hidden="true">
                <span
                  className="focus-timer__bar-fill"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="focus-timer__controls">
                {clock.phase === 'running' ? (
                  <Button key="pause" throttleMs={0} onClick={pause}>
                    <Pause size={14} aria-hidden="true" />
                    暂停
                  </Button>
                ) : (
                  <Button
                    key="resume"
                    variant="primary"
                    throttleMs={0}
                    onClick={resume}
                    autoFocus
                  >
                    <Play size={14} aria-hidden="true" />
                    继续
                  </Button>
                )}
                <Button
                  throttleMs={0}
                  onClick={requestComplete}
                  loading={busy}
                >
                  <Check size={14} aria-hidden="true" />
                  完成这件
                </Button>
                <Button
                  variant="text"
                  throttleMs={0}
                  onClick={requestSkip}
                  disabled={open.length < 2 || busy}
                >
                  <SkipForward size={14} aria-hidden="true" />
                  换一件
                </Button>
                <Button
                  variant="text"
                  throttleMs={0}
                  onClick={minimizeToBoard}
                >
                  回到看板
                </Button>
                <Button
                  variant="text"
                  throttleMs={0}
                  onClick={requestClose}
                >
                  <X size={14} aria-hidden="true" />
                  退出
                </Button>
              </div>
              <p className="focus-timer__hint">
                {isCountup
                  ? '已延续你原先的计时进度。「回到看板」可前往任务页并保持计时，「退出」则会彻底停止任务。'
                  : clock.kind === 'warmup'
                    ? '两分钟到了会问你一句，不会硬把你按在这儿。'
                    : `这 ${clock.total / 60} 分钟只属于这一件。手机扣下去，通知关掉。`}
              </p>
            </>
          )}

          {clock.phase === 'ask' && (
            <>
              <div
                className="focus-timer__clock focus-timer__clock--done"
                aria-live="off"
              >
                {format(clock.total)}
              </div>
              <p className="focus-timer__ask-title">
                {clock.kind === 'warmup' ? '还想继续吗？' : '这件做到哪儿了？'}
              </p>
              <p className="focus-timer__ask-sub">
                {clock.kind === 'warmup'
                  ? '两分钟已经给了。不想继续也完全没关系。'
                  : `${clock.total / 60} 分钟走完了。`}
              </p>
              <EyeCareNotice sessionKey={`${task.id}-${clock.total}-${clock.kind}`} />
              <div className="focus-timer__controls">
                {clock.kind === 'warmup' ? (
                  <>
                    <Button
                      variant="primary"
                      onClick={() => start(FOCUS_SECONDS, 'focus')}
                      autoFocus
                    >
                      好，接着做 25 分钟
                    </Button>
                    <Button onClick={() => start(WARMUP_SECONDS, 'warmup')}>
                      再来 2 分钟
                    </Button>
                    <Button onClick={confirmStopAndClose} loading={busy}>
                      就到这里
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      onClick={requestComplete}
                      loading={busy}
                      autoFocus
                    >
                      <Check size={14} aria-hidden="true" />
                      完成这件
                    </Button>
                    <Button onClick={() => start(FOCUS_SECONDS, 'focus')}>
                      再来 25 分钟
                    </Button>
                    <Button onClick={() => setConfirmKind('stop')}>
                      <X size={14} aria-hidden="true" />
                      停在这
                    </Button>
                  </>
                )}
              </div>
            </>
          )}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </>
      ) : (
        <>
          <h2 className="focus-timer__title" id="focus-timer-title">
            这一格清空了。
          </h2>
          <p className="focus-timer__meta">
            你刚刚把它们都做完了，或者这里本来就没有待办。
          </p>
          <div className="focus-timer__controls">
            <Button
              variant="primary"
              onClick={() => {
                setConfirmKind(null)
                clearFocus()
                if (onReturnToBoard) onReturnToBoard()
                else onClose()
              }}
            >
              回到看板
            </Button>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmKind === 'complete'}
        title="确认完成这项任务？"
        detail={
          task
            ? `将「${task.title}」标记为已完成${elapsedSeconds >= 30 ? `（本次已专注 ${elapsedLabel}，将同步记入专注统计）` : ''}。`
            : '确认标记当前任务为已完成。'
        }
        confirmLabel="确认完成"
        cancelLabel="再看看"
        confirmVariant="primary"
        loading={busy}
        onConfirm={complete}
        onClose={() => setConfirmKind(null)}
      />

      <ConfirmDialog
        open={confirmKind === 'stop'}
        title="确认停止并退出本次专注？"
        detail={
          task?.status === 'IN_PROGRESS'
            ? `当前已进行 ${elapsedLabel}，退出后将停止「${task.title}」并暂停任务计时${elapsedSeconds >= 30 ? '（已专注时长将同步记入统计）' : ''}。`
            : `当前已进行 ${elapsedLabel}${elapsedSeconds >= 30 ? '，退出前将为你记录已专注时长。' : '，退出后将重置本次计时。'}`
        }
        confirmLabel="停止并退出"
        cancelLabel="继续专注"
        confirmVariant="danger"
        loading={busy}
        onConfirm={confirmStopAndClose}
        onClose={() => setConfirmKind(null)}
      />

      <ConfirmDialog
        open={confirmKind === 'skip'}
        title="确认停止当前任务并换一件？"
        detail={
          task
            ? task.status === 'IN_PROGRESS'
              ? `「${task.title}」正在进行中（本次已专注 ${elapsedLabel}），切换后将停止该任务并暂停任务计时，退回待开始状态${elapsedSeconds >= 30 ? '（已专注时长将同步记入统计）' : ''}。`
              : `当前已专注 ${elapsedLabel}，切换后将结束「${task.title}」本次计时并切换到下一项任务${elapsedSeconds >= 30 ? '（已专注时长将同步记入统计）' : ''}。`
            : '确认结束当前专注并切换到下一项任务。'
        }
        confirmLabel="停止并换一件"
        cancelLabel="继续当前任务"
        confirmVariant="danger"
        loading={busy}
        onConfirm={confirmSkip}
        onClose={() => setConfirmKind(null)}
      />
    </div>
  )

  return typeof document !== 'undefined'
    ? createPortal(overlay, document.body)
    : overlay
}
