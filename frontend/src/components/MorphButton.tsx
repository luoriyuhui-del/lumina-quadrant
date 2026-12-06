import {
  useRef,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { Check } from '@phosphor-icons/react'

export type MorphButtonStatus = 'idle' | 'loading' | 'success' | 'error'

interface MorphButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant?: 'primary' | 'secondary' | 'text' | 'danger'
  status?: MorphButtonStatus
  loading?: boolean
  loadingLabel?: string
  successLabel?: string
  throttleMs?: number
  children: ReactNode
}

const DEFAULT_THROTTLE_MS = 350

/**
 * 形变提交按钮：
 * idle（常态）→ loading（收缩微圆角 + 细环加载）→ success（柔和打勾确认）/ error（轻微水平抖动）。
 * 延续 ui-ux-pro-max 规范：绝不预禁用表单提交按钮，仅在 loading 时拦截重入并内置节流阀。
 */
export function MorphButton({
  variant = 'primary',
  status,
  loading = false,
  loadingLabel = '处理中…',
  successLabel = '已完成',
  throttleMs = DEFAULT_THROTTLE_MS,
  className = '',
  type = 'button',
  disabled,
  onClick,
  children,
  ...props
}: MorphButtonProps) {
  const lastTriggerAtRef = useRef(0)
  const resolvedStatus: MorphButtonStatus =
    status ?? (loading ? 'loading' : 'idle')
  const isLoading = resolvedStatus === 'loading'

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (disabled || isLoading) {
      event.preventDefault()
      return
    }
    if (throttleMs > 0) {
      const now = Date.now()
      if (now - lastTriggerAtRef.current < throttleMs) {
        event.preventDefault()
        return
      }
      lastTriggerAtRef.current = now
    }
    onClick?.(event)
  }

  return (
    <button
      type={type}
      className={[
        'button',
        `button--${variant}`,
        'morph-button',
        `morph-button--${resolvedStatus}`,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      disabled={disabled || isLoading}
      aria-busy={isLoading}
      onClick={handleClick}
      {...props}
    >
      {resolvedStatus === 'loading' ? (
        <span key="loading" className="morph-button__inner">
          <span className="morph-button__spinner" aria-hidden="true" />
          <span>{loadingLabel}</span>
        </span>
      ) : resolvedStatus === 'success' ? (
        <span key="success" className="morph-button__inner">
          <Check size={14} weight="bold" aria-hidden="true" />
          <span>{successLabel}</span>
        </span>
      ) : (
        <span key="idle" className="morph-button__inner">
          {children}
        </span>
      )}
    </button>
  )
}
