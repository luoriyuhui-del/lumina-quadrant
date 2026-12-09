import { CircleNotch } from '@phosphor-icons/react'
import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'

interface ButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'onClick'
> {
  variant?: 'primary' | 'secondary' | 'text' | 'danger'
  loading?: boolean
  /**
   * 按钮点击节流冷却时间（毫秒）。默认 350ms 同步拦截高速双击/误触；
   * 若 onClick 返回 Promise，还将自动启用全程 in-flight 并发锁直至请求完成。
   * 如需关闭节流可显式传入 0。
   */
  throttleMs?: number
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void | Promise<unknown>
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
    const inFlightRef = useRef(false)
    const mountedRef = useRef(true)
    const [autoLoading, setAutoLoading] = useState(false)

    useEffect(() => {
      mountedRef.current = true
      return () => {
        mountedRef.current = false
      }
    }, [])

    const isBusy = loading || autoLoading

    function handleClick(event: MouseEvent<HTMLButtonElement>) {
      if (disabled || isBusy || inFlightRef.current) {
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
      const result = onClick?.(event)
      if (
        result &&
        typeof (result as PromiseLike<unknown>).then === 'function'
      ) {
        inFlightRef.current = true
        setAutoLoading(true)
        Promise.resolve(result).finally(() => {
          inFlightRef.current = false
          if (mountedRef.current) {
            setAutoLoading(false)
          }
        })
      }
    }

    return (
      <button
        ref={ref}
        className={`button button--${variant}${isBusy ? ' is-loading' : ''} ${className ?? ''}`}
        disabled={disabled || isBusy}
        aria-busy={isBusy || undefined}
        onClick={handleClick}
        {...props}
      >
        {isBusy && (
          <CircleNotch className="spinner" size={16} aria-hidden="true" />
        )}
        <span>{children}</span>
      </button>
    )
  },
)
