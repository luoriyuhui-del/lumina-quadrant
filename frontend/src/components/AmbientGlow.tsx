import { useEffect, useState } from 'react'
import {
  getAmbientTone,
  subscribeAmbient,
  type AmbientTone,
} from '../app/ambient'
import { useMotionPreference } from '../app/motion-context'

/**
 * 主色提取氛围光（Web 桌面端）：
 * 借鉴 Linear / Apple Music 极低饱和度环境染色，随当前象限、专注态或 AI 眉批态平滑呼吸过渡；
 * 静谧模式或系统减少动态效果时自动隐藏，零刺眼、零交互遮挡。
 */
export function AmbientGlow() {
  const { reduced } = useMotionPreference()
  const [tone, setTone] = useState<AmbientTone>(getAmbientTone)

  useEffect(() => subscribeAmbient(setTone), [])

  if (reduced) return null

  return (
    <div
      className={`ambient-glow ambient-glow--${tone}`}
      data-ambient-tone={tone}
      aria-hidden="true"
    />
  )
}
