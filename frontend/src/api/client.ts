import type {
  AiStatus,
  CaptureParseResponse,
  CreateTaskPayload,
  FocusSessionInput,
  MoveTaskInput,
  Quadrant,
  Review,
  ReviewDraftResult,
  ReviewInput,
  ReviewStreamCallbacks,
  ReviewStreamMeta,
  Task,
  TaskInput,
  TaskStatus,
  TodayTasks,
  Trends,
  UnstuckResponse,
  User,
  WeeklyReview,
  WeeklyReviewInput,
} from './types'

export class ApiError extends Error {
  status: number
  code: string
  details: Record<string, string> | null

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, string> | null = null,
  ) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      ...options,
      credentials: 'same-origin',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请检查网络后重试。')
  }

  if (
    response.status === 401 &&
    !path.endsWith('/auth/login') &&
    !path.endsWith('/auth/register') &&
    !path.endsWith('/auth/demo')
  ) {
    window.dispatchEvent(new Event('auth:unauthorized'))
  }
  if (!response.ok) {
    let error = {
      code: 'REQUEST_FAILED',
      message: '请求未完成，请稍后重试。',
      details: null,
    }
    try {
      error = await response.json()
    } catch {
      // The fallback above covers non-JSON proxy and server failures.
    }
    throw new ApiError(
      response.status,
      error.code,
      error.message,
      error.details,
    )
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

async function streamReview(
  path: string,
  date: string,
  callbacks: ReviewStreamCallbacks,
): Promise<void> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      signal: callbacks.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ date }),
    })
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'AbortError') return
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接 AI 流式服务，请检查网络后重试。')
  }

  if (response.status === 401) {
    window.dispatchEvent(new Event('auth:unauthorized'))
  }
  if (!response.ok) {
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

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const blocks = buffer.split(/\r?\n\r?\n/)
      buffer = blocks.pop() ?? ''
      for (const block of blocks) {
        if (block.trim()) dispatchBlock(block)
      }
    }
    if (buffer.trim()) dispatchBlock(buffer)
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'AbortError') return
    throw reason
  } finally {
    reader.releaseLock()
  }
}

export const api = {
  me: () => request<User>('/api/auth/me'),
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
  ) => {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(
      ([key, value]) => value && params.set(key, value),
    )
    return request<Task[]>(`/api/tasks?${params}`)
  },
  createTask: (input: CreateTaskPayload) =>
    request<Task>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  batchCreateTasks: (items: CreateTaskPayload[]) =>
    request<Task[]>('/api/tasks/batch', {
      method: 'POST',
      body: JSON.stringify({ items }),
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
  today: () => request<TodayTasks>('/api/tasks/today'),
  taskAction: (
    id: number,
    action: 'start' | 'complete' | 'cancel' | 'postpone' | 'reopen',
  ) => request<Task>(`/api/tasks/${id}/${action}`, { method: 'POST' }),
  recordFocusSession: (input: FocusSessionInput) =>
    request<unknown>('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  review: (date: string) => request<Review>(`/api/reviews/${date}`),
  saveReview: (date: string, input: ReviewInput) =>
    request<Review>(`/api/reviews/${date}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  weeklyReview: (weekStart: string) =>
    request<WeeklyReview>(`/api/reviews/weekly/${weekStart}`),
  saveWeeklyReview: (weekStart: string, input: WeeklyReviewInput) =>
    request<WeeklyReview>(`/api/reviews/weekly/${weekStart}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  trends: (days: number) =>
    request<Trends>(`/api/statistics/trends?days=${days}`),
  aiStatus: () => request<AiStatus>('/api/ai/status'),
  aiCaptureParse: (input: string) =>
    request<CaptureParseResponse>('/api/ai/capture-parse', {
      method: 'POST',
      body: JSON.stringify({ input }),
    }),
  aiUnstuckTask: (id: number, userNote?: string) =>
    request<UnstuckResponse>(`/api/ai/tasks/${id}/unstuck`, {
      method: 'POST',
      body: JSON.stringify({ userNote: userNote ?? null }),
    }),
  streamDailyReview: (date: string, callbacks: ReviewStreamCallbacks) =>
    streamReview('/api/ai/reviews/daily/stream', date, callbacks),
  streamWeeklyReview: (date: string, callbacks: ReviewStreamCallbacks) =>
    streamReview('/api/ai/reviews/weekly/stream', date, callbacks),
}
