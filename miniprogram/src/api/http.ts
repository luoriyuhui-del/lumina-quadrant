export const TOKEN_STORAGE_KEY = 'lumina_mp_token'

let cachedClientId: string | null = null
let unauthorizedNotified = false

export function generateMpIdempotencyKey(): string {
  return `mp-idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function resetUnauthorizedGuard(): void {
  unauthorizedNotified = false
}

export function getMpClientId(): string {
  if (cachedClientId) return cachedClientId
  cachedClientId = `mp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  return cachedClientId
}

export class ApiError extends Error {
  status: number
  code: number | string
  traceId: string | null

  constructor(
    status: number,
    code: number | string,
    message: string,
    traceId: string | null = null,
  ) {
    super(message)
    this.status = status
    this.code = code
    this.traceId = traceId
  }
}

interface ApiEnvelope<T = unknown> {
  code: number
  message: string
  data: T
  details?: unknown
  traceId?: string | null
}

function isApiEnvelope(value: unknown): value is ApiEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>).code === 'number' &&
    'data' in (value as Record<string, unknown>)
  )
}

function unwrapEnvelope<T>(status: number, raw: unknown): T {
  if (isApiEnvelope(raw)) {
    if (raw.code !== 200) {
      throw new ApiError(
        status,
        raw.code,
        raw.message || '请求未完成，请稍后重试',
        raw.traceId ?? null,
      )
    }
    return raw.data as T
  }
  return raw as T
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
  const configured = (
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
    (import.meta.env.VITE_API_BASE as string | undefined) ||
    ''
  ).trim()
  if (configured) {
    return configured.replace(/\/+$/, '')
  }
  if (import.meta.env.DEV) {
    return 'http://127.0.0.1:8082'
  }
  throw new Error(
    '生产环境微信小程序缺少 VITE_API_BASE_URL 配置，请在 miniprogram/.env.production 中指定 HTTPS 后端域名后重新构建。',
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
    if (token) {
      unauthorizedNotified = false
      uni.setStorageSync(TOKEN_STORAGE_KEY, token)
    } else {
      uni.removeStorageSync(TOKEN_STORAGE_KEY)
    }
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
    idempotent?: boolean
    idempotencyKey?: string
  } = {},
): Promise<T> {
  const token = getToken()
  const method = (options.method ?? 'GET').toUpperCase()
  const headers: Record<string, string> = {
    'X-Lumina-Client-Type': 'miniprogram',
  }
  if (options.data !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  if (method !== 'GET') {
    headers['X-Lumina-Client-Id'] = getMpClientId()
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey
  } else if (options.idempotent) {
    headers['Idempotency-Key'] = generateMpIdempotencyKey()
  }

  return new Promise<T>((resolve, reject) => {
    uni.request({
      url: `${apiBaseUrl()}${path}`,
      method: (options.method ?? 'GET') as 'GET' | 'POST' | 'PUT' | 'DELETE',
      header: headers,
      data: options.data as Record<string, unknown> | undefined,
      timeout: options.timeout ?? DEFAULT_REQUEST_TIMEOUT_MS,
      success: (res) => {
        if (
          res.statusCode === 401 &&
          !path.includes('/auth/login') &&
          !path.includes('/auth/register') &&
          !path.includes('/auth/demo')
        ) {
          setToken('')
          if (!unauthorizedNotified) {
            unauthorizedNotified = true
            uni.$emit('lumina:unauthorized')
          }
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          if (res.statusCode === 204) {
            resolve(undefined as T)
            return
          }
          try {
            resolve(unwrapEnvelope<T>(res.statusCode, res.data))
          } catch (err) {
            reject(err)
          }
          return
        }
        const payload = (res.data ?? {}) as {
          code?: number | string
          message?: string
          traceId?: string | null
        }
        reject(
          new ApiError(
            res.statusCode,
            payload.code ?? res.statusCode,
            payload.message || '请求未完成，请稍后重试',
            payload.traceId ?? null,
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
    const headers: Record<string, string> = {
      'X-Lumina-Client-Type': 'miniprogram',
    }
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
      let payload: { code: number | string; message: string; traceId?: string | null } = {
        code: res.status,
        message: '语音转写失败，请重试',
      }
      try {
        payload = (await res.json()) as {
          code: number | string
          message: string
          traceId?: string | null
        }
      } catch {
        // ignore parse failure
      }
      throw new ApiError(
        res.status,
        payload.code,
        payload.message,
        payload.traceId ?? null,
      )
    }
    return unwrapEnvelope<T>(res.status, await res.json())
  }
  // #endif

  return new Promise<T>((resolve, reject) => {
    const headers: Record<string, string> = {
      'X-Lumina-Client-Type': 'miniprogram',
    }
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
          try {
            resolve(unwrapEnvelope<T>(res.statusCode, parsed))
          } catch (err) {
            reject(err)
          }
          return
        }
        reject(
          new ApiError(
            res.statusCode,
            typeof parsed.code === 'number' || typeof parsed.code === 'string'
              ? parsed.code
              : res.statusCode,
            String(parsed.message ?? '语音转写失败，请重试'),
            typeof parsed.traceId === 'string' ? parsed.traceId : null,
          ),
        )
      },
      fail: () => {
        reject(new ApiError(0, 'NETWORK_ERROR', '语音上传失败，请检查网络'))
      },
    })
  })
}
