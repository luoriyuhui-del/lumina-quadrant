import { CircleNotch } from '@phosphor-icons/react'
import {
  forwardRef,
  useRef,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'text' | 'danger'
  loading?: boolean
  /**
   * 按钮点击节流冷却时间（毫秒）。默认 350ms 同步拦截高速双击/误触；
   * 如需关闭节流可显式传入 0。
   */
  throttleMs?: number
  children: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = 'secondary',
      loading = false,
      throttleMs = 350,
      children,
      disabled,
      className,
      onClick,
      ...props
    },
    ref,
  ) {
    const lastClickAtRef = useRef(-Infinity)

    function handleClick(event: MouseEvent<HTMLButtonElement>) {
      if (disabled || loading) {
        event.preventDefault()
        return
      }
      if (throttleMs > 0) {
        const now = Date.now()
        if (now - lastClickAtRef.current < throttleMs) {
          event.preventDefault()
          return
        }
        lastClickAtRef.current = now
      }
      onClick?.(event)
    }

    return (
      <button
        ref={ref}
        className={`button button--${variant} ${className ?? ''}`}
        disabled={disabled || loading}
        onClick={handleClick}
        {...props}
      >
        {loading && (
          <CircleNotch className="spinner" size={18} aria-hidden="true" />
        )}
        <span>{children}</span>
      </button>
    )
  },
)
