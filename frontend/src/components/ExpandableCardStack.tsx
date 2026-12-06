import { useState, type ReactNode } from 'react'
import { CaretDown, Stack } from '@phosphor-icons/react'

export interface StackCardItem {
  id: string
  content: ReactNode
}

interface ExpandableCardStackProps {
  title: string
  items: StackCardItem[]
  defaultExpanded?: boolean
  className?: string
}

/**
 * 可展开纸页卡片堆：
 * 折叠态层叠展示前 3 张纸页并微露边角，点击标题条平滑扇展成完整可操作列表。
 */
export function ExpandableCardStack({
  title,
  items,
  defaultExpanded = false,
  className = '',
}: ExpandableCardStackProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)

  if (items.length === 0) return null

  return (
    <div
      className={`card-stack${expanded ? ' is-expanded' : ''}${
        className ? ` ${className}` : ''
      }`}
    >
      <button
        type="button"
        className="card-stack__toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((current) => !current)}
      >
        <span className="card-stack__title">
          <Stack size={13} aria-hidden="true" />
          <span>{title}</span>
          <span className="card-stack__count">{items.length} 步</span>
        </span>
        <span className="card-stack__cta">
          <span>{expanded ? '收起叠卡' : '展开全部'}</span>
          <CaretDown
            size={12}
            className="card-stack__caret"
            aria-hidden="true"
          />
        </span>
      </button>

      <div className="card-stack__body">
        {items.map((item, index) => (
          <div
            key={item.id}
            className="card-stack__card"
            style={{
              zIndex: items.length - index,
              ['--stack-index' as string]: index,
            }}
            onClick={() => {
              if (!expanded && index > 0) setExpanded(true)
            }}
          >
            {item.content}
          </div>
        ))}
      </div>
    </div>
  )
}
