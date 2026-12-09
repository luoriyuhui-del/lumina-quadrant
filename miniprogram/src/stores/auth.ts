import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getToken, resetUnauthorizedGuard, setToken } from '@/api/http'
import { luminaApi } from '@/api/lumina'
import type { AuthUser } from '@/api/types'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null)
  const ready = ref(false)
  let listening = false
  let redirectingToLogin = false

  function redirectLoginOnce() {
    if (redirectingToLogin) return
    redirectingToLogin = true
    uni.reLaunch({
      url: '/pages/login/index',
      complete: () => {
        setTimeout(() => {
          redirectingToLogin = false
        }, 600)
      },
    })
  }

  function hydrate() {
    if (!listening) {
      listening = true
      uni.$on('lumina:unauthorized', () => {
        user.value = null
        redirectLoginOnce()
      })
    }
    const token = getToken()
    if (!token) {
      ready.value = true
      return
    }
    luminaApi
      .me()
      .then((me) => {
        user.value = me
      })
      .catch(() => {
        setToken('')
        user.value = null
      })
      .finally(() => {
        ready.value = true
      })
  }

  async function ensureAuthenticated(): Promise<boolean> {
    if (user.value) return true
    const token = getToken()
    if (!token) {
      redirectLoginOnce()
      return false
    }
    try {
      user.value = await luminaApi.me()
      return true
    } catch {
      setToken('')
      user.value = null
      redirectLoginOnce()
      return false
    }
  }

  async function login(username: string, password: string) {
    const res = await luminaApi.login(username, password)
    if (res.token) setToken(res.token)
    resetUnauthorizedGuard()
    redirectingToLogin = false
    user.value = res
  }

  async function register(username: string, displayName: string, password: string) {
    const res = await luminaApi.register(username, displayName, password)
    if (res.token) setToken(res.token)
    resetUnauthorizedGuard()
    redirectingToLogin = false
    user.value = res
  }

  async function startDemo() {
    const res = await luminaApi.startDemo()
    if (res.token) setToken(res.token)
    resetUnauthorizedGuard()
    redirectingToLogin = false
    user.value = res
  }

  async function resetDemo() {
    await luminaApi.resetDemo()
  }

  async function logout() {
    try {
      await luminaApi.logout()
    } finally {
      setToken('')
      user.value = null
      redirectLoginOnce()
    }
  }

  return {
    user,
    ready,
    hydrate,
    ensureAuthenticated,
    login,
    register,
    startDemo,
    resetDemo,
    logout,
  }
})
