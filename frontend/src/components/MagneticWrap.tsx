import { useRef, type PointerEvent, type ReactNode } from 'react'
import { useMotionPreference } from '../app/motion-context'

interface MagneticWrapProps {
  /** 最大弹性偏移像素（建议 ≤ 8px，保持克制） */
  maxOffset?: number
  className?: string
  children: ReactNode
}

/**
 * 磁吸按钮包装器：
 * 桌面鼠标靠近主 CTA 时产生轻微弹性引力偏移，离开后 spring 曲线平滑回弹。
 * 触屏设备与静谧模式下自动零开销降级。
 */
export function MagneticWrap({
  maxOffset = 7,
  className = '',
  children,
}: MagneticWrapProps) {
  const { reduced } = useMotionPreference()
  const ref = useRef<HTMLDivElement>(null)

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (reduced || event.pointerType !== 'mouse') return
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const relX = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)
    const relY = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)
    const tx = Math.max(-1, Math.min(1, relX)) * maxOffset
    const ty = Math.max(-1, Math.min(1, relY)) * maxOffset
    el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`
  }

  function onPointerLeave() {
    const el = ref.current
    if (!el) return
    el.style.transform = 'translate3d(0, 0, 0)'
  }

  return (
    <div
      ref={ref}
      className={`magnetic-wrap${className ? ` ${className}` : ''}`}
      data-cursor="cta"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      {children}
    </div>
  )
}
