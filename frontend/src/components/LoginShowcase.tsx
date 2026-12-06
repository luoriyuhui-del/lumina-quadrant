import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react'
import {
  Compass,
  Notebook,
  Sparkle,
} from '@phosphor-icons/react'
import { useMotionPreference } from '../app/motion-context'

const MANIFESTO_SEGMENTS = [
  '先捕获，',
  '再分诊；',
  '别和完美主义硬刚，',
  '先走两分钟第一步；',
  '把每一次推进写进复盘，',
  '让秩序长成复利。',
]

interface CapabilityItem {
  eyebrow: string
  title: string
  detail: string
  badge: string
  tone: 'q2' | 'q3' | 'ai'
  icon: ReactNode
}

const CAPABILITIES: CapabilityItem[] = [
  {
    eyebrow: '01 · CAPTURE',
    title: 'AI 自然语言分诊',
    detail: '随手倾倒一长段想法，自动拆成多条结构化任务、判别 Q1–Q4 并补齐 2 分钟起步动作。',
    badge: '确认入格 · 绝不越权',
    tone: 'q2',
    icon: <Sparkle size={18} aria-hidden="true" />,
  },
  {
    eyebrow: '02 · UNSTUCK',
    title: '抗拖延急救教练',
    detail: '识别停留超过 3 天或反复顺延的卡壳任务，诊断真实阻力并给出 3 个低阻力微步骤。',
    badge: '两分钟低阻力启动',
    tone: 'q3',
    icon: <Compass size={18} aria-hidden="true" />,
  },
  {
    eyebrow: '03 · REFLECT',
    title: 'SSE 流式日 / 周复盘',
    detail: '基于真实完成、顺延与专注时长实时流式起草复盘，安全追加不覆盖手写记录。',
    badge: '建议行动一键转任务',
    tone: 'ai',
    icon: <Notebook size={18} aria-hidden="true" />,
  },
]

/** 逐字母悬停回应短标题（保持屏幕阅读器完整语义） */
export function HoverLetterTitle({
  text,
  className = '',
}: {
  text: string
  className?: string
}) {
  return (
    <span className={`hover-letters ${className}`.trim()} aria-label={text}>
      {Array.from(text).map((char, index) => (
        <span
          key={`${char}-${index}`}
          className={char === ' ' ? 'hover-char hover-char--space' : 'hover-char'}
          style={{ ['--char-i' as string]: index }}
          aria-hidden="true"
        >
          {char === ' ' ? '\u00A0' : char}
        </span>
      ))}
    </span>
  )
}

/** 分层视差卡片：3D 轻量微倾 + 背景光晕/主体/前景角标三层独立位移 */
function LayeredParallaxCard({ item }: { item: CapabilityItem }) {
  const { reduced } = useMotionPreference()
  const cardRef = useRef<HTMLElement>(null)

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    if (reduced || event.pointerType !== 'mouse') return
    const el = cardRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const nx = (event.clientX - rect.left) / rect.width - 0.5
    const ny = (event.clientY - rect.top) / rect.height - 0.5
    el.style.setProperty('--tilt-x', `${(-ny * 9).toFixed(2)}deg`)
    el.style.setProperty('--tilt-y', `${(nx * 10).toFixed(2)}deg`)
    el.style.setProperty('--layer-x', `${(nx * 14).toFixed(1)}px`)
    el.style.setProperty('--layer-y', `${(ny * 12).toFixed(1)}px`)
    el.style.setProperty('--spot-x', `${Math.round(event.clientX - rect.left)}px`)
    el.style.setProperty('--spot-y', `${Math.round(event.clientY - rect.top)}px`)
    el.dataset.tilting = '1'
  }

  function onPointerLeave() {
    const el = cardRef.current
    if (!el) return
    el.style.setProperty('--tilt-x', '0deg')
    el.style.setProperty('--tilt-y', '0deg')
    el.style.setProperty('--layer-x', '0px')
    el.style.setProperty('--layer-y', '0px')
    delete el.dataset.tilting
  }

  return (
    <article
      ref={cardRef}
      className={`parallax-card parallax-card--${item.tone}`}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      <div className="parallax-card__glow" aria-hidden="true" />
      <div className="parallax-card__body">
        <div className="parallax-card__top">
          <span className="parallax-card__icon">{item.icon}</span>
          <span className="parallax-card__eyebrow">{item.eyebrow}</span>
        </div>
        <h3 className="parallax-card__title">{item.title}</h3>
        <p className="parallax-card__detail">{item.detail}</p>
        <span className="parallax-card__badge">{item.badge}</span>
      </div>
    </article>
  )
}

/** 登录门面页下方导览带：滚动逐字点亮宣言 + 三张分层视差 AI 能力卡 */
export function LoginShowcaseBand() {
  const { reduced } = useMotionPreference()
  const revealRef = useRef<HTMLDivElement>(null)
  const [litCount, setLitCount] = useState(
    reduced ? MANIFESTO_SEGMENTS.length : 1,
  )

  useEffect(() => {
    if (reduced) return
    let rafId: number | null = null

    const update = () => {
      rafId = null
      const el = revealRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vh = window.innerHeight || 800
      // 当区块从视口 88% 滚动至 28% 时线性点亮所有短句
      const progress = Math.max(
        0,
        Math.min(1, (vh * 0.88 - rect.top) / (vh * 0.6)),
      )
      const count = Math.max(
        1,
        Math.min(
          MANIFESTO_SEGMENTS.length,
          Math.ceil(progress * MANIFESTO_SEGMENTS.length),
        ),
      )
      setLitCount(count)
    }

    const onScroll = () => {
      if (rafId === null) rafId = window.requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (rafId !== null) window.cancelAnimationFrame(rafId)
    }
  }, [reduced])

  return (
    <section
      className="login-showcase"
      aria-labelledby="showcase-manifesto-title"
    >
      <div ref={revealRef} className="scroll-reveal">
        <p className="scroll-reveal__eyebrow">EDITORIAL WORKFLOW · 秩序与节奏</p>
        <h2 id="showcase-manifesto-title" className="scroll-reveal__text">
          {MANIFESTO_SEGMENTS.map((segment, index) => (
            <span
              key={segment}
              className={`scroll-reveal__seg${
                reduced || index < litCount ? ' is-lit' : ''
              }`}
            >
              {segment}
            </span>
          ))}
        </h2>
      </div>

      <div className="parallax-grid">
        {CAPABILITIES.map((item) => (
          <LayeredParallaxCard key={item.eyebrow} item={item} />
        ))}
      </div>
    </section>
  )
}
