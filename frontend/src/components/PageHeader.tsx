import type { ReactNode } from 'react'

export function PageHeader({
  title,
  description,
  eyebrow = 'Lumina Quadrant',
  action,
}: {
  title: string
  description: string
  eyebrow?: string
  action?: ReactNode
}) {
  return (
    <header className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="lead">{description}</p>
      </div>
      {action && <div className="page-header__action">{action}</div>}
    </header>
  )
}
