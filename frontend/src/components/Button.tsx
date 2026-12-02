import { CircleNotch } from '@phosphor-icons/react'
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'text' | 'danger'
  loading?: boolean
  children: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = 'secondary',
      loading = false,
      children,
      disabled,
      className,
      ...props
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        className={`button button--${variant} ${className ?? ''}`}
        disabled={disabled || loading}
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
