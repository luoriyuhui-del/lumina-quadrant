import { useEffect, useRef, useState } from 'react'
import { useMotionPreference } from '../app/motion-context'

type CursorMode = 'default' | 'drag' | 'hold' | 'dial' | 'cta' | 'hidden'

const CURSOR_LABELS: Partial<Record<CursorMode, string>> = {
  drag: 'DRAG',
  hold: 'HOLD',
  dial: 'DIAL',
}

function isTextEditable(el: Element | null): boolean {
  if (!el) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return (el as HTMLElement).isContentEditable === true
}

/**
 * 桌面精细指针专属情境光标：
 * - 悬停可拖拽手柄显「DRAG」、长按按钮显「HOLD」、旋钮显「DIAL」、主 CTA 轻微呼吸扩张；
 * - 遇到任何文本输入控件自动隐身，绝不干扰中文打字与原生 I-beam 光标；
 * - 触屏设备与「静谧模式」自动卸载零开销。
 */
export function ContextualCursor() {
  const { reduced } = useMotionPreference()
  const [finePointer, setFinePointer] = useState(false)
  const [visible, setVisible] = useState(false)
  const [mode, setMode] = useState<CursorMode>('default')
  const [pressed, setPressed] = useState(false)

  const ringRef = useRef<HTMLDivElement>(null)
  const targetRef = useRef({ x: -100, y: -100 })
  const currentRef = useRef({ x: -100, y: -100 })
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const query = window.matchMedia('(hover: hover) and (pointer: fine)')
    const sync = () => setFinePointer(query.matches)
    sync()
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', sync)
      return () => query.removeEventListener('change', sync)
    }
    return undefined
  }, [])

  useEffect(() => {
    if (reduced || !finePointer) return

    const animate = () => {
      const cur = currentRef.current
      const tgt = targetRef.current
      cur.x += (tgt.x - cur.x) * 0.24
      cur.y += (tgt.y - cur.y) * 0.24
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${cur.x.toFixed(1)}px, ${cur.y.toFixed(1)}px, 0)`
      }
      if (Math.abs(tgt.x - cur.x) > 0.2 || Math.abs(tgt.y - cur.y) > 0.2) {
        rafRef.current = window.requestAnimationFrame(animate)
      } else {
        rafRef.current = null
      }
    }

    const ensureLoop = () => {
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(animate)
      }
    }

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      targetRef.current.x = event.clientX
      targetRef.current.y = event.clientY
      setVisible(true)
      ensureLoop()

      const el = event.target as Element | null
      if (isTextEditable(el)) {
        setMode('hidden')
        return
      }
      const tagged = el?.closest<HTMLElement>('[data-cursor]')
      const kind = tagged?.dataset.cursor
      if (kind === 'drag' || kind === 'hold' || kind === 'dial' || kind === 'cta') {
        setMode(kind)
      } else {
        setMode('default')
      }
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') setPressed(true)
    }
    const onPointerUp = () => setPressed(false)
    const onLeave = () => setVisible(false)

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    document.addEventListener('mouseleave', onLeave)

    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      document.removeEventListener('mouseleave', onLeave)
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [reduced, finePointer])

  if (reduced || !finePointer) return null

  const label = CURSOR_LABELS[mode]
  const hidden = !visible || mode === 'hidden'

  return (
    <div
      ref={ringRef}
      className={[
        'context-cursor',
        `context-cursor--${mode}`,
        pressed ? 'is-pressed' : '',
        hidden ? 'is-hidden' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-hidden="true"
    >
      {label && <span className="context-cursor__label">{label}</span>}
    </div>
  )
}
