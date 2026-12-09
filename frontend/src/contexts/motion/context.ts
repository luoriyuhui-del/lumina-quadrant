import { createContext, useContext } from 'react'

export interface MotionPreferenceContextValue {
  /** 用户手动开启的一键「静谧模式」 */
  calmMode: boolean
  /** 操作系统级 prefers-reduced-motion: reduce */
  systemReduced: boolean
  /** 综合降级状态：任一为 true 即关闭装饰性动效 */
  reduced: boolean
  setCalmMode: (value: boolean) => void
  toggleCalmMode: () => void
}

const defaultValue: MotionPreferenceContextValue = {
  calmMode: false,
  systemReduced: false,
  reduced: false,
  setCalmMode: () => {},
  toggleCalmMode: () => {},
}

export const MotionPreferenceContext =
  createContext<MotionPreferenceContextValue>(defaultValue)

export function useMotionPreference() {
  return useContext(MotionPreferenceContext)
}
