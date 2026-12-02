import { useCallback, useEffect, useRef, useState } from 'react'
import { Pause } from '@phosphor-icons/react'
import { Button } from './Button'

const HOLD_MS = 1000

/**
 * 按住一秒才生效的暂停键。
 *
 * 番茄钟的假设是「这 25 分钟不打断自己」，如果暂停一点就灵，
 * 它会变成逃生舱，25 分钟会碎成八个三分钟。加一秒阻力，
 * 不是不让你停，是让你在停之前有整整一秒可以反悔。
 */
export function HoldToPause({ onHold }: { onHold: () => void }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef<number | null>(null)

  const cancel = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    setHolding(false)
  }, [])

  const start = useCallback(() => {
    if (timer.current !== null) return
    setHolding(true)
    timer.current = window.setTimeout(() => {
      timer.current = null
      setHolding(false)
      onHold()
    }, HOLD_MS)
  }, [onHold])

  useEffect(() => cancel, [cancel])

  return (
    <Button
      className={`hold-button${holding ? ' is-holding' : ''}`}
      onPointerDown={(event) => {
        event.preventDefault()
        start()
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        if (!event.repeat) start()
      }}
      onKeyUp={(event) => {
        if (event.key === 'Enter' || event.key === ' ') cancel()
      }}
      aria-label="按住一秒暂停计时"
    >
      <Pause size={14} aria-hidden="true" />
      {holding ? '继续按住…' : '按住暂停'}
    </Button>
  )
}
