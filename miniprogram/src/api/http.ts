export const TOKEN_STORAGE_KEY = 'lumina_mp_token'

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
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
  const headers: Record<string, string> = {}
  if (options.data !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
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
