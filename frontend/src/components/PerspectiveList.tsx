import { useEffect, useRef, type ReactNode } from 'react'
import { useMotionPreference } from '@/contexts/motion'

interface PerspectiveListProps {
  children: ReactNode
  className?: string
}

/**
 * 滚动透视列表（Web 桌面端）：
 * 借鉴 Apple VisionOS / Scroll-Driven 3D Perspective，
 * 使用单一合并 RAF 滚动采样，仅在元素进入/离开视口边缘 26% 区域时施加极克制透视微倾（<= 3.4deg），
 * 屏幕中心主阅读区始终保持 100% 锐利零形变；静谧模式自动停用。
 */
export function PerspectiveList({
  children,
  className = '',
}: PerspectiveListProps) {
  const { reduced } = useMotionPreference()
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = listRef.current
    if (!container) return
    const items = Array.from(
      container.querySelectorAll<HTMLElement>('[data-perspective-item]'),
    )
    if (reduced) {
      items.forEach((el) => {
        el.style.removeProperty('--p-tilt')
        el.style.removeProperty('--p-scale')
        el.style.removeProperty('--p-opacity')
      })
      return
    }

    const scrollParent =
      container.closest<HTMLElement>('.main-scroll, .main-content') ?? window
    let rafId = 0

    const update = () => {
      rafId = 0
      const viewportHeight =
        scrollParent === window
          ? window.innerHeight
          : (scrollParent as HTMLElement).clientHeight
      const parentTop =
        scrollParent === window
          ? 0
          : (scrollParent as HTMLElement).getBoundingClientRect().top
      const centerY = parentTop + viewportHeight * 0.5
      const halfSpan = Math.max(200, viewportHeight * 0.5)

      const nodes = container.querySelectorAll<HTMLElement>(
        '[data-perspective-item]',
      )
      nodes.forEach((el) => {
        const rect = el.getBoundingClientRect()
        const itemCenter = rect.top + rect.height * 0.5
        const normalized = Math.max(
          -1.2,
          Math.min(1.2, (itemCenter - centerY) / halfSpan),
        )
        const abs = Math.abs(normalized)
        // 中央 60% 阅读区完全静止锐利，仅视口边缘优雅微倾
        const edge = Math.max(0, (abs - 0.58) / 0.62)
        const tilt = (normalized > 0 ? 1 : -1) * edge * 3.4
        const scale = 1 - edge * 0.022
        const opacity = 1 - edge * 0.14
        el.style.setProperty('--p-tilt', `${tilt.toFixed(2)}deg`)
        el.style.setProperty('--p-scale', scale.toFixed(4))
        el.style.setProperty('--p-opacity', opacity.toFixed(3))
      })
    }

    const schedule = () => {
      if (rafId) return
      rafId = requestAnimationFrame(update)
    }

    update()
    scrollParent.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(schedule)
      resizeObserver.observe(container)
      if (scrollParent !== window) {
        resizeObserver.observe(scrollParent as HTMLElement)
      }
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      scrollParent.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      resizeObserver?.disconnect()
    }
  }, [reduced])

  return (
    <div
      ref={listRef}
      className={`perspective-list${reduced ? ' is-calm' : ''}${className ? ` ${className}` : ''}`}
    >
      {children}
    </div>
  )
}
