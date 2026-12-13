import { clearQueryCache } from '@/stores/queryCache'
import { getClientId } from '@/services/realtimeSync'
import { toast } from '@/stores/toast'
import type {
  AiStatus,
  CaptureParseResponse,
  CreateTaskPayload,
  FocusSessionInput,
  Heatmap,
  MorningBriefing,
  MoveTaskInput,
  Quadrant,
  RestDay,
  Review,
  ReviewDraftResult,
  ReviewInput,
  ReviewStreamCallbacks,
  ReviewStreamMeta,
  Task,
  TaskInput,
  TaskStatus,
  TodayDashboard,
  TodayTasks,
  Trends,
  UnstuckResponse,
  User,
  VoiceTranscribeResponse,
  WeeklyReview,
  WeeklyReviewInput,
} from './types'

export class ApiError extends Error {
  status: number
  code: number | string
  details: Record<string, string> | null
  traceId: string | null

  constructor(
    status: number,
    code: number | string,
    message: string,
    details: Record<string, string> | null = null,
    traceId: string | null = null,
  ) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
    this.traceId = traceId
  }
}

interface ApiEnvelope<T = unknown> {
  code: number
  message: string
  data: T
  details?: Record<string, string> | null
  timestamp?: string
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

function notifyGlobalError(err: ApiError, silentToast: boolean) {
  if (silentToast) return
  if (err.status === 403) {
    toast.error('权限不足', err.message)
  } else if (err.status === 429) {
    toast.info('请求过于频繁', err.message)
  } else if (err.status >= 500) {
    toast.error(
      '服务暂时异常',
      err.traceId ? `${err.message}（追踪号 ${err.traceId}）` : err.message,
    )
  }
}

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000
const AI_REQUEST_TIMEOUT_MS = 60_000
const AI_STREAM_TOTAL_TIMEOUT_MS = 120_000
const AI_STREAM_IDLE_TIMEOUT_MS = 45_000
const inFlightMutations = new Map<string, Promise<unknown>>()

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

const AUTH_RESET_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/demo',
  '/auth/demo/reset',
  '/auth/logout',
]

export function isAbortError(reason: unknown): boolean {
  return (
    (reason instanceof DOMException || reason instanceof Error) &&
    reason.name === 'AbortError'
  )
}

export function isNetworkError(reason: unknown): boolean {
  if (reason instanceof ApiError) {
    return reason.status === 0 || reason.code === 'NETWORK_ERROR'
  }
  return reason instanceof TypeError
}

interface RequestOptions extends RequestInit {
  timeoutMs?: number
  idempotent?: boolean
  idempotencyKey?: string
  silentToast?: boolean
}

function createTimedAbortSignal(
  externalSignal: AbortSignal | null | undefined,
  timeoutMs: number,
): {
  signal: AbortSignal
  didTimeout: () => boolean
  cleanup: () => void
} {
  const controller = new AbortController()
  let timedOut = false

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason)
  }

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason)
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }

  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true
          controller.abort()
        }, timeoutMs)
      : null

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      if (timer !== null) clearTimeout(timer)
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort)
      }
    },
  }
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    signal,
    idempotent = false,
    idempotencyKey,
    silentToast = false,
    ...fetchOptions
  } = options
  const method = (fetchOptions.method ?? 'GET').toUpperCase()
  const isMutation = method !== 'GET' && method !== 'HEAD'
  const effectiveDedupeKey =
    isMutation && !signal
      ? typeof fetchOptions.body === 'string'
        ? `${method}:${path}:${fetchOptions.body}`
        : fetchOptions.body == null
          ? `${method}:${path}`
          : null
      : null

  if (effectiveDedupeKey) {
    const existing = inFlightMutations.get(effectiveDedupeKey)
    if (existing) {
      return existing as Promise<T>
    }
  }

  const run = async (): Promise<T> => {
    const timed = createTimedAbortSignal(signal, timeoutMs)

    let response: Response
    try {
      const isFormData =
        typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData
      response = await fetch(path, {
        ...fetchOptions,
        signal: timed.signal,
        credentials: 'same-origin',
        headers: {
          ...(fetchOptions.body && !isFormData
            ? { 'Content-Type': 'application/json' }
            : {}),
          'X-Lumina-Client-Type': 'web',
          ...(isMutation ? { 'X-Lumina-Client-Id': getClientId() } : {}),
          ...(idempotencyKey
            ? { 'Idempotency-Key': idempotencyKey }
            : idempotent
              ? { 'Idempotency-Key': generateIdempotencyKey() }
              : {}),
          ...fetchOptions.headers,
        },
      })
    } catch (reason) {
      if (timed.didTimeout()) {
        throw new ApiError(408, 'REQUEST_TIMEOUT', '请求超时，请检查网络后重试。')
      }
      if (signal?.aborted || isAbortError(reason)) {
        throw reason instanceof Error
          ? reason
          : new DOMException('Request aborted', 'AbortError')
      }
      throw new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请检查网络后重试。')
    } finally {
      timed.cleanup()
    }

    if (
      response.status === 401 &&
      !path.endsWith('/auth/login') &&
      !path.endsWith('/auth/register') &&
      !path.endsWith('/auth/demo')
    ) {
      clearQueryCache()
      window.dispatchEvent(new Event('auth:unauthorized'))
    }
    if (!response.ok) {
      let error: {
        code: number | string
        message: string
        details: Record<string, string> | null
        traceId?: string | null
      } = {
        code: response.status,
        message: '请求未完成，请稍后重试。',
        details: null,
        traceId: response.headers?.get('X-Trace-Id') ?? null,
      }
      try {
        const body = (await response.json()) as Partial<ApiEnvelope>
        error = {
          code: body.code ?? error.code,
          message: body.message || error.message,
          details: (body.details as Record<string, string> | null) ?? null,
          traceId: body.traceId ?? error.traceId,
        }
      } catch {
        // The fallback above covers non-JSON proxy and server failures.
      }
      const apiError = new ApiError(
        response.status,
        error.code,
        error.message,
        error.details,
        error.traceId ?? null,
      )
      notifyGlobalError(apiError, silentToast)
      throw apiError
    }
    if (isMutation && AUTH_RESET_PATHS.some((suffix) => path.endsWith(suffix))) {
      clearQueryCache()
    }
    if (response.status === 204) return undefined as T
    const raw = (await response.json()) as unknown
    if (isApiEnvelope(raw)) {
      if (raw.code !== 200) {
        const apiError = new ApiError(
          response.status,
          raw.code,
          raw.message || '请求未完成，请稍后重试。',
          raw.details ?? null,
          raw.traceId ?? response.headers?.get('X-Trace-Id') ?? null,
        )
        notifyGlobalError(apiError, silentToast)
        throw apiError
      }
      return raw.data as T
    }
    return raw as T
  }

  const promise = run()
  if (effectiveDedupeKey) {
    inFlightMutations.set(effectiveDedupeKey, promise)
    const release = () => {
      if (inFlightMutations.get(effectiveDedupeKey) === promise) {
        inFlightMutations.delete(effectiveDedupeKey)
      }
    }
    promise.then(release, release)
  }
  return promise
}

async function streamReview(
  path: string,
  date: string,
  callbacks: ReviewStreamCallbacks,
  timeouts?: { totalMs?: number; idleMs?: number },
): Promise<void> {
  const totalMs = timeouts?.totalMs ?? AI_STREAM_TOTAL_TIMEOUT_MS
  const idleMs = timeouts?.idleMs ?? AI_STREAM_IDLE_TIMEOUT_MS
  const timed = createTimedAbortSignal(callbacks.signal, totalMs)
  let idleTimedOut = false
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  const streamAbortController = new AbortController()

  const forwardTimedAbort = () =>
    streamAbortController.abort(timed.signal.reason)
  if (timed.signal.aborted) {
    streamAbortController.abort(timed.signal.reason)
  } else {
    timed.signal.addEventListener('abort', forwardTimedAbort, { once: true })
  }

  const clearIdleTimer = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer)
      idleTimer = null
    }
  }
  const resetIdleTimer = () => {
    clearIdleTimer()
    if (idleMs > 0) {
      idleTimer = setTimeout(() => {
        idleTimedOut = true
        streamAbortController.abort()
      }, idleMs)
    }
  }

  let response: Response
  resetIdleTimer()
  try {
    response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      signal: streamAbortController.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'X-Lumina-Client-Type': 'web',
      },
      body: JSON.stringify({ date }),
    })
  } catch (reason) {
    clearIdleTimer()
    timed.cleanup()
    timed.signal.removeEventListener('abort', forwardTimedAbort)
    if (timed.didTimeout() || idleTimedOut) {
      throw new ApiError(
        408,
        'REQUEST_TIMEOUT',
        'AI 流式响应超时，请稍后重试。',
      )
    }
    if (
      callbacks.signal?.aborted ||
      (reason instanceof DOMException && reason.name === 'AbortError')
    ) {
      return
    }
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接 AI 流式服务，请检查网络后重试。')
  }

  if (response.status === 401) {
    clearQueryCache()
    window.dispatchEvent(new Event('auth:unauthorized'))
  }
  if (!response.ok) {
    clearIdleTimer()
    timed.cleanup()
    timed.signal.removeEventListener('abort', forwardTimedAbort)
    let error = {
      code: 'REQUEST_FAILED',
      message: 'AI 复盘生成失败，请稍后重试。',
      details: null,
    }
    try {
      error = await response.json()
    } catch {
      // Fallback for non-JSON errors.
    }
    throw new ApiError(
      response.status,
      error.code,
      error.message,
      error.details,
    )
  }

  const reader = response.body?.getReader()
  if (!reader) {
    clearIdleTimer()
    timed.cleanup()
    timed.signal.removeEventListener('abort', forwardTimedAbort)
    throw new ApiError(500, 'STREAM_UNSUPPORTED', '当前浏览器不支持流式读取。')
  }

  const decoder = new TextDecoder()
  let buffer = ''

  const dispatchBlock = (block: string) => {
    let eventName = 'message'
    const dataLines: string[] = []
    for (const rawLine of block.split(/\r?\n/)) {
      if (rawLine.startsWith('event:')) {
        eventName = rawLine.slice(6).trim()
      } else if (rawLine.startsWith('data:')) {
        dataLines.push(rawLine.slice(5).trim())
      }
    }
    if (dataLines.length === 0) return
    const rawData = dataLines.join('\n')
    const parsed = JSON.parse(rawData)
    if (eventName === 'meta') {
      callbacks.onMeta?.(parsed as ReviewStreamMeta)
    } else if (eventName === 'delta') {
      callbacks.onDelta?.(String(parsed.section ?? ''), String(parsed.text ?? ''))
    } else if (eventName === 'done') {
      callbacks.onDone?.(parsed as ReviewDraftResult)
    } else if (eventName === 'error') {
      throw new ApiError(
        502,
        String(parsed.code ?? 'AI_STREAM_ERROR'),
        String(parsed.message ?? 'AI 流式生成中断，请稍后重试。'),
      )
    }
  }

  const readChunkWithWatchdog = () =>
    new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
      const onAbort = () => {
        reader.cancel().catch(() => {})
        reject(new DOMException('Stream aborted', 'AbortError'))
      }
      if (streamAbortController.signal.aborted) {
        onAbort()
        return
      }
      streamAbortController.signal.addEventListener('abort', onAbort, {
        once: true,
      })
      reader.read().then(
        (result) => {
          streamAbortController.signal.removeEventListener('abort', onAbort)
          resolve(result)
        },
        (err) => {
          streamAbortController.signal.removeEventListener('abort', onAbort)
          reject(err)
        },
      )
    })

  try {
    resetIdleTimer()
    while (true) {
      const { value, done } = await readChunkWithWatchdog()
      if (done) break
      resetIdleTimer()
      buffer += decoder.decode(value, { stream: true })
      const blocks = buffer.split(/\r?\n\r?\n/)
      buffer = blocks.pop() ?? ''
      for (const block of blocks) {
        if (block.trim()) dispatchBlock(block)
      }
    }
    if (buffer.trim()) dispatchBlock(buffer)
  } catch (reason) {
    if (timed.didTimeout() || idleTimedOut) {
      throw new ApiError(
        408,
        'REQUEST_TIMEOUT',
        'AI 流式响应超时，请稍后重试。',
      )
    }
    if (
      callbacks.signal?.aborted ||
      (reason instanceof DOMException && reason.name === 'AbortError')
    ) {
      return
    }
    throw reason
  } finally {
    clearIdleTimer()
    timed.cleanup()
    timed.signal.removeEventListener('abort', forwardTimedAbort)
    reader.releaseLock()
  }
}

export const api = {
  me: (signal?: AbortSignal) => request<User>('/api/auth/me', { signal }),
  login: (username: string, password: string) =>
    request<User>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  register: (username: string, displayName: string, password: string) =>
    request<User>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, displayName, password }),
    }),
  startDemo: () => request<User>('/api/auth/demo', { method: 'POST' }),
  resetDemo: () => request<void>('/api/auth/demo/reset', { method: 'POST' }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  tasks: (
    filters: {
      status?: TaskStatus
      quadrant?: Quadrant
      plannedDate?: string
    } = {},
    signal?: AbortSignal,
  ) => {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(
      ([key, value]) => value && params.set(key, value),
    )
    return request<Task[]>(`/api/tasks?${params}`, {
      signal,
      silentToast: true,
    })
  },
  createTask: (
    input: CreateTaskPayload,
    options?: { idempotencyKey?: string },
  ) =>
    request<Task>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
      idempotent: true,
      idempotencyKey: options?.idempotencyKey,
    }),
  batchCreateTasks: (
    items: CreateTaskPayload[],
    options?: { idempotencyKey?: string },
  ) =>
    request<Task[]>('/api/tasks/batch', {
      method: 'POST',
      body: JSON.stringify({ items }),
      idempotent: true,
      idempotencyKey: options?.idempotencyKey,
    }),
  updateTask: (id: number, input: Partial<TaskInput>) =>
    request<Task>(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  moveTask: (id: number, input: MoveTaskInput) =>
    request<Task>(`/api/tasks/${id}/move`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  deleteTask: (id: number) =>
    request<void>(`/api/tasks/${id}`, { method: 'DELETE' }),
  today: (signal?: AbortSignal) =>
    request<TodayTasks>('/api/tasks/today', { signal }),
  todayDashboard: (date?: string, signal?: AbortSignal) => {
    const query = date ? `?date=${encodeURIComponent(date)}` : ''
    return request<TodayDashboard>(`/api/dashboard/today${query}`, {
      signal,
      silentToast: true,
    })
  },
  taskAction: (
    id: number,
    action: 'start' | 'stop' | 'complete' | 'cancel' | 'postpone' | 'reopen',
  ) => request<Task>(`/api/tasks/${id}/${action}`, { method: 'POST' }),
  recordFocusSession: (
    input: FocusSessionInput,
    options?: { idempotencyKey?: string },
  ) =>
    request<unknown>('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify(input),
      idempotent: true,
      idempotencyKey: options?.idempotencyKey,
    }),
  review: (date: string, signal?: AbortSignal) =>
    request<Review>(`/api/reviews/${date}`, { signal, silentToast: true }),
  saveReview: (date: string, input: ReviewInput) =>
    request<Review>(`/api/reviews/${date}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  weeklyReview: (weekStart: string, signal?: AbortSignal) =>
    request<WeeklyReview>(`/api/reviews/weekly/${weekStart}`, {
      signal,
      silentToast: true,
    }),
  saveWeeklyReview: (weekStart: string, input: WeeklyReviewInput) =>
    request<WeeklyReview>(`/api/reviews/weekly/${weekStart}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  trends: (days: number, signal?: AbortSignal) =>
    request<Trends>(`/api/statistics/trends?days=${days}`, {
      signal,
      silentToast: true,
    }),
  heatmap: (days = 365, signal?: AbortSignal) =>
    request<Heatmap>(`/api/statistics/heatmap?days=${days}`, {
      signal,
      silentToast: true,
    }),
  restDay: (date: string, signal?: AbortSignal) =>
    request<RestDay>(`/api/rest-days/${date}`, { signal }),
  enableRestDay: (date: string, note?: string | null) =>
    request<RestDay>(`/api/rest-days/${date}`, {
      method: 'PUT',
      body: JSON.stringify({ note: note ?? null }),
    }),
  disableRestDay: (date: string) =>
    request<RestDay>(`/api/rest-days/${date}`, {
      method: 'DELETE',
    }),
  aiStatus: (signal?: AbortSignal) =>
    request<AiStatus>('/api/ai/status', { signal }),
  aiCaptureParse: (input: string, signal?: AbortSignal) =>
    request<CaptureParseResponse>('/api/ai/capture-parse', {
      method: 'POST',
      body: JSON.stringify({ input }),
      timeoutMs: AI_REQUEST_TIMEOUT_MS,
      signal,
    }),
  aiUnstuckTask: (id: number, userNote?: string, signal?: AbortSignal) =>
    request<UnstuckResponse>(`/api/ai/tasks/${id}/unstuck`, {
      method: 'POST',
      body: JSON.stringify({ userNote: userNote ?? null }),
      timeoutMs: AI_REQUEST_TIMEOUT_MS,
      signal,
    }),
  streamDailyReview: (
    date: string,
    callbacks: ReviewStreamCallbacks,
    timeouts?: { totalMs?: number; idleMs?: number },
  ) => streamReview('/api/ai/reviews/daily/stream', date, callbacks, timeouts),
  streamWeeklyReview: (
    date: string,
    callbacks: ReviewStreamCallbacks,
    timeouts?: { totalMs?: number; idleMs?: number },
  ) => streamReview('/api/ai/reviews/weekly/stream', date, callbacks, timeouts),
  getMorningBriefing: (date?: string, signal?: AbortSignal) => {
    const query = date ? `?date=${encodeURIComponent(date)}` : ''
    return request<MorningBriefing>(`/api/ai/morning-briefing${query}`, {
      signal,
    })
  },
  generateMorningBriefing: (
    date?: string,
    forceRefresh = false,
    signal?: AbortSignal,
  ) =>
    request<MorningBriefing>('/api/ai/morning-briefing', {
      method: 'POST',
      body: JSON.stringify({ date: date ?? null, forceRefresh }),
      timeoutMs: AI_REQUEST_TIMEOUT_MS,
      signal,
    }),
  transcribeVoice: (
    audio: Blob,
    filename = 'voice.webm',
    signal?: AbortSignal,
  ) => {
    const form = new FormData()
    form.append('audio', audio, filename)
    return request<VoiceTranscribeResponse>('/api/ai/transcribe', {
      method: 'POST',
      body: form,
      timeoutMs: AI_REQUEST_TIMEOUT_MS,
      signal,
    })
  },
}
