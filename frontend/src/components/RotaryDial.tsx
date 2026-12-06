import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react'

interface RotaryDialProps {
  /** 当前分钟数 */
  value: number
  min?: number
  max?: number
  /** 磁吸停靠档位（靠近 ±1 分钟自动轻吸附） */
  snaps?: number[]
  label?: string
  onChange: (minutes: number) => void
}

const DEFAULT_SNAPS = [2, 15, 25, 45, 60]
const START_ANGLE = -135
const SWEEP_ANGLE = 270
const RADIUS = 54
const CX = 70
const CY = 70

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  }
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
) {
  const start = polar(cx, cy, r, endAngle)
  const end = polar(cx, cy, r, startAngle)
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1'
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
}

/**
 * 机械阻尼专注调时旋钮（2–90 分钟）：
 * 支持鼠标/触控旋转拖拽、滚轮微调（Shift+滚轮 ±5m）及完整 WCAG role="slider" 键盘控制。
 */
export function RotaryDial({
  value,
  min = 2,
  max = 90,
  snaps = DEFAULT_SNAPS,
  label = '调节专注时长',
  onChange,
}: RotaryDialProps) {
  const dialRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)

  const clamped = Math.max(min, Math.min(max, value))
  const ratio = (clamped - min) / Math.max(1, max - min)
  const currentAngle = START_ANGLE + ratio * SWEEP_ANGLE

  function commit(raw: number, allowSnap: boolean) {
    let next = Math.max(min, Math.min(max, Math.round(raw)))
    if (allowSnap) {
      const snapped = snaps.find((mark) => Math.abs(mark - next) <= 1)
      if (snapped !== undefined) next = snapped
    }
    if (next !== clamped) onChange(next)
  }

  function updateFromPointer(clientX: number, clientY: number) {
    const el = dialRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    // 顶部为 0°，右侧为正，左侧为负 (-180..180)
    const deg = (Math.atan2(clientX - cx, -(clientY - cy)) * 180) / Math.PI
    const bounded = Math.max(START_ANGLE, Math.min(START_ANGLE + SWEEP_ANGLE, deg))
    const nextRatio = (bounded - START_ANGLE) / SWEEP_ANGLE
    commit(min + nextRatio * (max - min), true)
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    setDragging(true)
    updateFromPointer(event.clientX, event.clientY)
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragging) return
    updateFromPointer(event.clientX, event.clientY)
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!dragging) return
    event.currentTarget.releasePointerCapture?.(event.pointerId)
    setDragging(false)
  }

  function onWheel(event: WheelEvent<HTMLDivElement>) {
    event.preventDefault()
    const step = event.shiftKey ? 5 : 1
    const delta = event.deltaY < 0 ? step : -step
    commit(clamped + delta, false)
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault()
      commit(clamped + 1, false)
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault()
      commit(clamped - 1, false)
    } else if (event.key === 'PageUp') {
      event.preventDefault()
      commit(clamped + 5, false)
    } else if (event.key === 'PageDown') {
      event.preventDefault()
      commit(clamped - 5, false)
    } else if (event.key === 'Home') {
      event.preventDefault()
      commit(min, false)
    } else if (event.key === 'End') {
      event.preventDefault()
      commit(max, false)
    }
  }

  const trackPath = describeArc(CX, CY, RADIUS, START_ANGLE, START_ANGLE + SWEEP_ANGLE)
  const activePath =
    ratio > 0.004
      ? describeArc(CX, CY, RADIUS, START_ANGLE, currentAngle)
      : ''
  const knobTip = polar(CX, CY, RADIUS - 12, currentAngle)

  return (
    <div
      ref={dialRef}
      className={`rotary-dial${dragging ? ' is-dragging' : ''}`}
      role="slider"
      tabIndex={0}
      data-cursor="dial"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
      aria-valuetext={`${clamped} 分钟`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      onKeyDown={onKeyDown}
    >
      <svg className="rotary-dial__svg" viewBox="0 0 140 140" aria-hidden="true">
        <path className="rotary-dial__track" d={trackPath} />
        {activePath && <path className="rotary-dial__active" d={activePath} />}
        {snaps.map((mark) => {
          const markRatio = (mark - min) / Math.max(1, max - min)
          const angle = START_ANGLE + markRatio * SWEEP_ANGLE
          const p1 = polar(CX, CY, RADIUS + 6, angle)
          const p2 = polar(CX, CY, RADIUS + 10, angle)
          return (
            <line
              key={mark}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              className={`rotary-dial__tick${clamped === mark ? ' is-hit' : ''}`}
            />
          )
        })}
        <circle className="rotary-dial__cap" cx={CX} cy={CY} r={RADIUS - 16} />
        <circle
          className="rotary-dial__dot"
          cx={knobTip.x}
          cy={knobTip.y}
          r={4.2}
        />
      </svg>
      <div className="rotary-dial__readout">
        <span className="rotary-dial__num num">{clamped}</span>
        <span className="rotary-dial__unit">分钟</span>
      </div>
    </div>
  )
}
