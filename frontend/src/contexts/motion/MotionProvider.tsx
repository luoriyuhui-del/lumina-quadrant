import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { MotionPreferenceContext } from './context'

const CALM_MODE_STORAGE_KEY = 'lumina-calm-mode'

function readStoredCalmMode(): boolean {
  try {
    return localStorage.getItem(CALM_MODE_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function readSystemReduced(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const [calmMode, setCalmModeState] = useState<boolean>(readStoredCalmMode)
  const [systemReduced, setSystemReduced] =
    useState<boolean>(readSystemReduced)

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return
    }
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (event: MediaQueryListEvent) => {
      setSystemReduced(event.matches)
    }
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    }
    return undefined
  }, [])

  const reduced = calmMode || systemReduced

  useEffect(() => {
    document.documentElement.dataset.motion = reduced ? 'calm' : 'full'
  }, [reduced])

  const setCalmMode = useCallback((value: boolean) => {
    setCalmModeState(value)
    try {
      localStorage.setItem(CALM_MODE_STORAGE_KEY, value ? '1' : '0')
    } catch {
      /* 隐私模式下忽略 */
    }
  }, [])

  const toggleCalmMode = useCallback(() => {
    setCalmModeState((current) => {
      const next = !current
      try {
        localStorage.setItem(CALM_MODE_STORAGE_KEY, next ? '1' : '0')
      } catch {
        /* 隐私模式下忽略 */
      }
      return next
    })
  }, [])

  const value = useMemo(
    () => ({
      calmMode,
      systemReduced,
      reduced,
      setCalmMode,
      toggleCalmMode,
    }),
    [calmMode, systemReduced, reduced, setCalmMode, toggleCalmMode],
  )

  return (
    <MotionPreferenceContext.Provider value={value}>
      {children}
    </MotionPreferenceContext.Provider>
  )
}
