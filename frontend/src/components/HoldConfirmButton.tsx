import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'

export interface HoldConfirmButtonProps {
  /** 常态文案，例如「按住删除」 */
  label?: string
  /** 长按中显示的文案，例如「继续按住」 */
  holdingLabel?: string
  /** 执行中显示的文案 */
  loadingLabel?: string
  /** 长按触发时长（毫秒），默认 1200ms */
  durationMs?: number
  variant?: 'danger' | 'secondary' | 'text'
  size?: 'sm' | 'md'
  disabled?: boolean
  loading?: boolean
  icon?: ReactNode
  onConfirm: () => void | Promise<void>
  className?: string
  ariaLabel?: string
  title?: string
}

const STROKE_WIDTH = 2

/**
 * 构造「从按钮顶部正中出发、沿圆角边缘顺时针绕满一周」的闭合路径。
 * 配合 pathLength=100 与 stroke-dashoffset: 100 -> 0，任意宽高按钮都能精准贴边走线。
 */
function buildClockwiseTopCenterPath(
  width: number,
  height: number,
  radius: number,
): string {
  const half = STROKE_WIDTH / 2
  const x0 = half
  const y0 = half
  const x1 = Math.max(half + 2, width - half)
  const y1 = Math.max(half + 2, height - half)
  const r = Math.max(0, Math.min(radius, (x1 - x0) / 2, (y1 - y0) / 2))
  const midX = width / 2

  return [
    `M ${midX} ${y0}`,
    `H ${x1 - r}`,
    `A ${r} ${r} 0 0 1 ${x1} ${y0 + r}`,
    `V ${y1 - r}`,
    `A ${r} ${r} 0 0 1 ${x1 - r} ${y1}`,
    `H ${x0 + r}`,
    `A ${r} ${r} 0 0 1 ${x0} ${y1 - r}`,
    `V ${y0 + r}`,
    `A ${r} ${r} 0 0 1 ${x0 + r} ${y0}`,
    `H ${midX}`,
  ].join(' ')
}

export function HoldConfirmButton({
  label = '按住删除',
  holdingLabel = '继续按住',
  loadingLabel = '处理中…',
  durationMs = 1200,
  variant = 'danger',
  size = 'sm',
  disabled = false,
  loading = false,
  icon,
  onConfirm,
  className = '',
  ariaLabel,
  title,
}: HoldConfirmButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const timerRef = useRef<number | null>(null)
  const busyRef = useRef(false)
  const [holding, setHolding] = useState(false)
  const [running, setRunning] = useState(false)
  const [box, setBox] = useState({ width: 96, height: 32, radius: 999 })

  const measure = useCallback(() => {
    const el = buttonRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const computed = window.getComputedStyle(el)
    const parsedRadius = Number.parseFloat(computed.borderTopLeftRadius)
    setBox({
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      radius: Number.isFinite(parsedRadius) ? parsedRadius : rect.height / 2,
    })
  }, [])

  useLayoutEffect(() => {
    measure()
    const el = buttonRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [measure, label, holdingLabel])

  const cancel = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setHolding(false)
  }, [])

  useEffect(() => cancel, [cancel])

  const triggerConfirm = useCallback(async () => {
    if (busyRef.current) return
    busyRef.current = true
    setRunning(true)
    try {
      await onConfirm()
    } finally {
      busyRef.current = false
      setRunning(false)
    }
  }, [onConfirm])

  const startHold = useCallback(() => {
    if (disabled || loading || running || busyRef.current) return
    if (timerRef.current !== null) return
    measure()
    setHolding(true)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setHolding(false)
      void triggerConfirm()
    }, durationMs)
  }, [disabled, loading, running, measure, durationMs, triggerConfirm])

  const isBusy = loading || running

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    event.preventDefault()
    startHold()
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    if (!event.repeat) startHold()
  }

  function onKeyUp(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Enter' || event.key === ' ') cancel()
  }

  const ringPath = buildClockwiseTopCenterPath(
    box.width,
    box.height,
    box.radius,
  )

  const style = {
    '--hold-duration': `${durationMs}ms`,
  } as CSSProperties

  return (
    <button
      ref={buttonRef}
      type="button"
      className={[
        'hold-confirm',
        'has-tooltip',
        `hold-confirm--${variant}`,
        `hold-confirm--${size}`,
        holding ? 'is-holding' : '',
        isBusy ? 'is-loading' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={style}
      disabled={disabled || isBusy}
      data-cursor="hold"
      aria-busy={isBusy}
      aria-label={ariaLabel ?? `${label}（长按 ${Math.round(durationMs / 100) / 10} 秒确认）`}
      data-tooltip={title ?? `按住 ${Math.round(durationMs / 100) / 10} 秒立即执行`}
      data-tooltip-pos="top"
      onPointerDown={onPointerDown}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onBlur={cancel}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
    >
      <svg
        className="hold-confirm__svg"
        viewBox={`0 0 ${box.width} ${box.height}`}
        aria-hidden="true"
      >
        <path
          className="hold-confirm__track"
          d={ringPath}
          pathLength={100}
          fill="none"
          strokeWidth={STROKE_WIDTH}
        />
        <path
          className="hold-confirm__progress"
          d={ringPath}
          pathLength={100}
          fill="none"
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
        />
      </svg>
      <span className="hold-confirm__content">
        {icon && <span className="hold-confirm__icon" aria-hidden="true">{icon}</span>}
        <span>{isBusy ? loadingLabel : holding ? holdingLabel : label}</span>
      </span>
    </button>
  )
}
