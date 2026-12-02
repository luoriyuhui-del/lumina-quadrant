import { Button } from './Button'

export function LoadingState({ label = '正在读取数据' }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <span className="skeleton-line" aria-hidden="true" />
      <span className="skeleton-line skeleton-line--short" aria-hidden="true" />
      <span>{label}…</span>
    </div>
  )
}

export function ErrorState({
  message,
  retry,
}: {
  message: string
  retry?: () => void
}) {
  return (
    <div className="error-state" role="alert">
      <p>{message}</p>
      {retry && <Button onClick={retry}>重新读取</Button>}
    </div>
  )
}

export function EmptyState({
  title,
  detail,
  action,
}: {
  title: string
  detail: string
  action?: React.ReactNode
}) {
  return (
    <div className="empty-state">
      <p>{title}</p>
      <p>{detail}</p>
      {action}
    </div>
  )
}
