import { Pause } from '@phosphor-icons/react'
import { HoldConfirmButton } from './HoldConfirmButton'

const HOLD_MS = 1000

/**
 * 按住一秒才生效的暂停键。
 *
 * 复用 HoldConfirmButton 的顺时针顶中点走边描边动效，
 * 给 25 分钟专注加上一秒反悔阻力。
 */
export function HoldToPause({ onHold }: { onHold: () => void }) {
  return (
    <HoldConfirmButton
      label="按住暂停"
      holdingLabel="继续按住…"
      durationMs={HOLD_MS}
      variant="secondary"
      size="md"
      icon={<Pause size={14} />}
      onConfirm={onHold}
      ariaLabel="按住一秒暂停计时"
      title="按住 1 秒暂停当前专注"
    />
  )
}
