import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type WheelEvent,
} from 'react'
import { CaretLeft, CaretRight } from '@phosphor-icons/react'

interface HorizontalScrollStripProps {
  label: string
  className?: string
  children: ReactNode
}

/**
 * 横向滚动区块：
 * 带动态左右羽化边缘遮罩、按钮步进、滚轮横向映射与底部平滑进度条。
 */
export function HorizontalScrollStrip({
  label,
  className = '',
  children,
}: HorizontalScrollStripProps) {
  const railRef = useRef<HTMLDivElement>(null)
  const [canLeft, setCanLeft] = useState(false)
  const [canRight, setCanRight] = useState(false)
  const [progress, setProgress] = useState(0)

  const syncScroll = useCallback(() => {
    const el = railRef.current
    if (!el) return
    const maxScroll = el.scrollWidth - el.clientWidth
    if (maxScroll <= 2) {
      setCanLeft(false)
      setCanRight(false)
      setProgress(1)
      return
    }
    setCanLeft(el.scrollLeft > 4)
    setCanRight(el.scrollLeft < maxScroll - 4)
    setProgress(Math.max(0, Math.min(1, el.scrollLeft / maxScroll)))
  }, [])

  useEffect(() => {
    syncScroll()
    const el = railRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(syncScroll)
    observer.observe(el)
    return () => observer.disconnect()
  }, [syncScroll, children])

  function step(direction: -1 | 1) {
    const el = railRef.current
    if (!el) return
    const delta = Math.max(180, Math.round(el.clientWidth * 0.65)) * direction
    el.scrollBy({ left: delta, behavior: 'smooth' })
  }

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    const el = railRef.current
    if (!el) return
    const maxScroll = el.scrollWidth - el.clientWidth
    if (maxScroll <= 2) return
    // 仅在横向滚轮或按住 Shift 时接管，避免劫持页面正常纵向滚动
    if (event.shiftKey && Math.abs(event.deltaY) > 0) {
      event.preventDefault()
      el.scrollLeft += event.deltaY
    }
  }

  return (
    <div
      className={[
        'h-strip',
        canLeft ? 'has-left' : '',
        canRight ? 'has-right' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="h-strip__stage">
        {canLeft && (
          <button
            type="button"
            className="h-strip__nav h-strip__nav--left"
            onClick={() => step(-1)}
            aria-label={`向左滚动${label}`}
          >
            <CaretLeft size={14} aria-hidden="true" />
          </button>
        )}
        <div
          ref={railRef}
          className="h-strip__rail"
          role="region"
          aria-label={label}
          onScroll={syncScroll}
          onWheel={handleWheel}
        >
          {children}
        </div>
        {canRight && (
          <button
            type="button"
            className="h-strip__nav h-strip__nav--right"
            onClick={() => step(1)}
            aria-label={`向右滚动${label}`}
          >
            <CaretRight size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {(canLeft || canRight) && (
        <div className="h-strip__track" aria-hidden="true">
          <div
            className="h-strip__bar"
            style={{ transform: `scaleX(${Math.max(0.14, progress)})` }}
          />
        </div>
      )}
    </div>
  )
}
