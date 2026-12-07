import { useEffect, useRef, useState } from 'react'
import { Check, Play, SkipForward, X } from '@phosphor-icons/react'
import { api, ApiError } from '../api/client'
import type { Quadrant, Task } from '../api/types'
import {
  clearFocus,
  readFocus,
  saveFocus,
  type FocusClock,
} from '../app/focusSession'
import { Button } from './Button'
import { EyeCareNotice } from './EyeCareNotice'
import { HoldToPause } from './HoldToPause'
import { MagneticWrap } from './MagneticWrap'
import { RotaryDial } from './RotaryDial'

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
}

function format(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** 用截止时间反算剩余秒数：后台标签被冻结时也能算准。 */
function remainingOf(endAt: number) {
  return Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
}

function restore(pinnedTaskId: number | null): FocusClock {
  const saved = readFocus()
  if (!saved || saved.clock.phase === 'idle') return INITIAL
  if (pinnedTaskId !== null && saved.taskId !== pinnedTaskId) return INITIAL
  const clock = saved.clock
  if (clock.phase === 'running' && clock.endAt) {
    const remaining = remainingOf(clock.endAt)
    if (remaining <= 0) {
      return { ...clock, remaining: 0, endAt: null, phase: 'ask' }
    }
    return { ...clock, remaining }
  }
  return clock
}

export function FocusTimer({
  tasks,
  quadrant,
  pinnedTaskId = null,
  onClose,
  onCompleted,
}: {
  tasks: Task[]
  quadrant: { id: Quadrant; title: string }
  /** 从任务卡的「专注」进来时，把这件排到最前面。 */
  pinnedTaskId?: number | null
  onClose: () => void
  onCompleted: () => void
}) {
  const [doneIds, setDoneIds] = useState<number[]>([])
  const [skipped, setSkipped] = useState<number[]>([])
  const [clock, setClock] = useState<FocusClock>(() => restore(pinnedTaskId))
  const [dialMinutes, setDialMinutes] = useState(2)
  const sessionLoggedRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  function close() {
    clearFocus()
    onClose()
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      clearFocus()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  useEffect(() => {
    if (clock.phase !== 'running' || !clock.endAt) return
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
  }, [clock.phase, clock.endAt])

  useEffect(() => {
    if (!task || clock.phase === 'idle') return
    saveFocus({
      taskId: task.id,
      quadrant: quadrant.id,
      clock,
      savedAt: Date.now(),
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
    setClock({
      endAt: Date.now() + seconds * 1000,
      remaining: seconds,
      total: seconds,
      kind,
      phase: 'running',
    })
  }

  function pause() {
    setClock((current) => {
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
    setClock((current) => ({
      ...current,
      endAt: Date.now() + current.remaining * 1000,
      phase: 'running',
    }))
  }

  function reset() {
    clearFocus()
    setClock(INITIAL)
  }

  async function complete() {
    if (!task || busy) return
    setBusy(true)
    setError(null)
    try {
      const liveRemaining =
        clock.phase === 'running' && clock.endAt
          ? remainingOf(clock.endAt)
          : clock.remaining
      const elapsed = Math.max(0, clock.total - liveRemaining)
      if (clock.phase !== 'idle' && elapsed >= 30) {
        persistSession(elapsed, true)
      }
      await api.taskAction(task.id, 'complete')
      setDoneIds((current) => [...current, task.id])
      setSkipped([])
      reset()
      onCompleted()
    } catch (reason) {
      setError(
        reason instanceof ApiError ? reason.message : '没能标记完成，请重试。',
      )
    } finally {
      setBusy(false)
    }
  }

  function skip() {
    if (!task) return
    setSkipped((current) => [...current, task.id])
    reset()
  }

  const progress = Math.round(
    ((clock.total - clock.remaining) / clock.total) * 100,
  )
  const ticking = clock.phase === 'running' || clock.phase === 'paused'

  return (
    <div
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
                onClick={close}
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
                  <HoldToPause onHold={pause} />
                ) : (
                  <Button variant="primary" onClick={resume} autoFocus>
                    <Play size={14} aria-hidden="true" />
                    继续
                  </Button>
                )}
                <Button onClick={complete} loading={busy}>
                  <Check size={14} aria-hidden="true" />
                  完成这件
                </Button>
                <Button
                  variant="text"
                  onClick={skip}
                  disabled={open.length < 2}
                >
                  <SkipForward size={14} aria-hidden="true" />
                  换一件
                </Button>
                <Button variant="text" onClick={close}>
                  <X size={14} aria-hidden="true" />
                  退出
                </Button>
              </div>
              <p className="focus-timer__hint">
                {clock.kind === 'warmup'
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
                    <Button onClick={close}>就到这里</Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      onClick={complete}
                      loading={busy}
                      autoFocus
                    >
                      <Check size={14} aria-hidden="true" />
                      完成这件
                    </Button>
                    <Button onClick={() => start(FOCUS_SECONDS, 'focus')}>
                      再来 25 分钟
                    </Button>
                    <Button onClick={reset}>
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
            <Button variant="primary" onClick={close}>
              回到看板
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
