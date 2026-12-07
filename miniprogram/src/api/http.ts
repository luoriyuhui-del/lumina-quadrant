export const TOKEN_STORAGE_KEY = 'lumina_mp_token'

let cachedClientId: string | null = null

export function getMpClientId(): string {
  if (cachedClientId) return cachedClientId
  cachedClientId = `mp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  return cachedClientId
}

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function isMpNetworkError(reason: unknown): boolean {
  if (reason instanceof ApiError) {
    return reason.status === 0 || reason.code === 'NETWORK_ERROR'
  }
  return reason instanceof TypeError
}

export function apiBaseUrl(): string {
  // #ifdef H5
  return ''
  // #endif
  // #ifndef H5
  return (
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
    (import.meta.env.VITE_API_BASE as string | undefined) ||
    'http://127.0.0.1:8082'
  )
  // #endif
}

export function getToken(): string {
  try {
    return (uni.getStorageSync(TOKEN_STORAGE_KEY) as string) || ''
  } catch {
    return ''
  }
}

export function setToken(token: string) {
  try {
    if (token) uni.setStorageSync(TOKEN_STORAGE_KEY, token)
    else uni.removeStorageSync(TOKEN_STORAGE_KEY)
  } catch {
    // ignore storage errors
  }
}

export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000
export const AI_REQUEST_TIMEOUT_MS = 60_000

export function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
    data?: Record<string, unknown> | unknown[]
    timeout?: number
  } = {},
): Promise<T> {
  const token = getToken()
  const method = (options.method ?? 'GET').toUpperCase()
  const headers: Record<string, string> = {}
  if (options.data !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  if (method !== 'GET') {
    headers['X-Lumina-Client-Id'] = getMpClientId()
  }

  return new Promise<T>((resolve, reject) => {
    uni.request({
      url: `${apiBaseUrl()}${path}`,
      method: (options.method ?? 'GET') as 'GET' | 'POST' | 'PUT' | 'DELETE',
      header: headers,
      data: options.data as Record<string, unknown> | undefined,
      timeout: options.timeout ?? DEFAULT_REQUEST_TIMEOUT_MS,
      success: (res) => {
        if (res.statusCode === 401 && !path.includes('/auth/login') && !path.includes('/auth/register') && !path.includes('/auth/demo')) {
          setToken('')
          uni.$emit('lumina:unauthorized')
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          if (res.statusCode === 204) {
            resolve(undefined as T)
            return
          }
          resolve(res.data as T)
          return
        }
        const payload = (res.data ?? {}) as { code?: string; message?: string }
        reject(
          new ApiError(
            res.statusCode,
            payload.code || 'REQUEST_FAILED',
            payload.message || '请求未完成，请稍后重试',
          ),
        )
      },
      fail: (err) => {
        const msg = typeof err?.errMsg === 'string' ? err.errMsg.toLowerCase() : ''
        if (msg.includes('timeout')) {
          reject(new ApiError(408, 'REQUEST_TIMEOUT', '请求超时，请检查网络后重试'))
          return
        }
        reject(new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请检查网络'))
      },
    })
  })
}

export async function uploadAudio<T>(
  path: string,
  source: Blob | string,
  filename = 'voice.mp3',
): Promise<T> {
  const token = getToken()
  // #ifdef H5
  if (typeof source !== 'string') {
    const form = new FormData()
    form.append('audio', source, filename)
    const headers: Record<string, string> = {}
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
    const res = await fetch(`${apiBaseUrl()}${path}`, {
      method: 'POST',
      headers,
      body: form,
      credentials: 'same-origin',
    })
    if (!res.ok) {
      let payload = { code: 'REQUEST_FAILED', message: '语音转写失败，请重试' }
      try {
        payload = (await res.json()) as { code: string; message: string }
      } catch {
        // ignore parse failure
      }
      throw new ApiError(res.status, payload.code, payload.message)
    }
    return (await res.json()) as T
  }
  // #endif

  return new Promise<T>((resolve, reject) => {
    const headers: Record<string, string> = {}
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
    uni.uploadFile({
      url: `${apiBaseUrl()}${path}`,
      filePath: typeof source === 'string' ? source : '',
      name: 'audio',
      header: headers,
      timeout: AI_REQUEST_TIMEOUT_MS,
      success: (res) => {
        let parsed: Record<string, unknown> = {}
        try {
          parsed = JSON.parse(res.data || '{}') as Record<string, unknown>
        } catch {
          parsed = {}
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(parsed as T)
          return
        }
        reject(
          new ApiError(
            res.statusCode,
            String(parsed.code ?? 'STT_FAILED'),
            String(parsed.message ?? '语音转写失败，请重试'),
          ),
        )
      },
      fail: () => {
        reject(new ApiError(0, 'NETWORK_ERROR', '语音上传失败，请检查网络'))
      },
    })
  })
}
