import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { api, isAbortError } from '@/api/client'
import type { User } from '@/api/types'
import { broadcastAuthEvent, subscribeAuthEvents } from '@/services/authSync'
import { clearQueryCache } from '@/stores/queryCache'
import { AuthContext } from './context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    api
      .me(controller.signal)
      .then((currentUser) => {
        if (active) setUser(currentUser)
      })
      .catch((reason: unknown) => {
        if (!active || isAbortError(reason)) return
        setUser(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    const unauthorized = () => {
      clearQueryCache()
      setUser(null)
      broadcastAuthEvent('logout')
    }
    window.addEventListener('auth:unauthorized', unauthorized)

    const unsubscribe = subscribeAuthEvents((message) => {
      clearQueryCache()
      if (message.type === 'logout') {
        setUser(null)
        return
      }
      if (message.type === 'login') {
        api
          .me()
          .then((syncedUser) => {
            if (active) setUser(syncedUser)
          })
          .catch(() => {
            if (active) setUser(null)
          })
        return
      }
      if (message.type === 'demo-reset') {
        window.location.reload()
      }
    })

    return () => {
      active = false
      controller.abort()
      window.removeEventListener('auth:unauthorized', unauthorized)
      unsubscribe()
    }
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const signedIn = await api.login(username, password)
    clearQueryCache()
    setUser(signedIn)
    broadcastAuthEvent('login')
  }, [])

  const register = useCallback(
    async (username: string, displayName: string, password: string) => {
      const signedIn = await api.register(username, displayName, password)
      clearQueryCache()
      setUser(signedIn)
      broadcastAuthEvent('login')
    },
    [],
  )

  const startDemo = useCallback(async () => {
    const demoUser = await api.startDemo()
    clearQueryCache()
    setUser(demoUser)
    broadcastAuthEvent('login')
  }, [])

  const resetDemo = useCallback(async () => {
    await api.resetDemo()
    clearQueryCache()
    broadcastAuthEvent('demo-reset')
  }, [])

  const logout = useCallback(async () => {
    await api.logout()
    clearQueryCache()
    setUser(null)
    broadcastAuthEvent('logout')
  }, [])

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      register,
      startDemo,
      resetDemo,
      logout,
    }),
    [user, loading, login, register, startDemo, resetDemo, logout],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
