import { AI_REQUEST_TIMEOUT_MS, request, uploadAudio } from './http'
import { streamReviewSse, type StreamCallbacks } from './stream'
import type {
  AiStatus,
  AuthUser,
  CaptureParseResponse,
  CreateTaskPayload,
  DailyReview,
  MorningBriefing,
  Quadrant,
  RestDay,
  Task,
  TodayTasks,
  Trends,
  UnstuckResponse,
  VoiceTranscribeResponse,
  WeeklyReview,
} from './types'

export const luminaApi = {
  me: () => request<AuthUser>('/api/auth/me'),
  login: (username: string, password: string) =>
    request<AuthUser>('/api/auth/login', {
      method: 'POST',
      data: { username, password },
    }),
  register: (username: string, displayName: string, password: string) =>
    request<AuthUser>('/api/auth/register', {
      method: 'POST',
      data: { username, displayName, password },
    }),
  startDemo: () => request<AuthUser>('/api/auth/demo', { method: 'POST' }),
  resetDemo: () => request<void>('/api/auth/demo/reset', { method: 'POST' }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),

  today: () => request<TodayTasks>('/api/tasks/today'),
  tasks: (params: { status?: string; quadrant?: Quadrant } = {}) => {
    const query = Object.entries(params)
      .filter(([, value]) => Boolean(value))
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&')
    return request<Task[]>(`/api/tasks${query ? `?${query}` : ''}`)
  },
  createTask: (
    payload: CreateTaskPayload,
    options?: { idempotencyKey?: string },
  ) =>
    request<Task>('/api/tasks', {
      method: 'POST',
      data: payload as unknown as Record<string, unknown>,
      idempotent: true,
      idempotencyKey: options?.idempotencyKey,
    }),
  batchCreateTasks: (
    items: CreateTaskPayload[],
    options?: { idempotencyKey?: string },
  ) =>
    request<Task[]>('/api/tasks/batch', {
      method: 'POST',
      data: { items },
      idempotent: true,
      idempotencyKey: options?.idempotencyKey,
    }),
  // 微信小程序原生 wx.request 不保证支持 PATCH，统一走后端兼容的 PUT 接口
  updateTask: (id: number, patch: Record<string, unknown>) =>
    request<Task>(`/api/tasks/${id}`, { method: 'PUT', data: patch }),
  taskAction: (
    id: number,
    action: 'start' | 'complete' | 'cancel' | 'postpone' | 'reopen',
  ) => request<Task>(`/api/tasks/${id}/${action}`, { method: 'POST' }),
  deleteTask: (id: number) =>
    request<void>(`/api/tasks/${id}`, { method: 'DELETE' }),

  recordFocusSession: (
    payload: {
      taskId: number | null
      mode: 'warmup' | 'focus' | 'long'
      plannedSeconds: number
      actualSeconds: number
      completed: boolean
    },
    options?: { idempotencyKey?: string },
  ) =>
    request<unknown>('/api/focus-sessions', {
      method: 'POST',
      data: payload,
      idempotent: true,
      idempotencyKey: options?.idempotencyKey,
    }),

  dailyReview: (date: string) => request<DailyReview>(`/api/reviews/${date}`),
  saveDailyReview: (
    date: string,
    payload: {
      wentWell: string | null
      obstacles: string | null
      tomorrowImprovement: string | null
    },
  ) => request<DailyReview>(`/api/reviews/${date}`, { method: 'PUT', data: payload }),

  weeklyReview: (weekStart: string) =>
    request<WeeklyReview>(`/api/reviews/weekly/${weekStart}`),
  saveWeeklyReview: (
    weekStart: string,
    payload: {
      highlights: string | null
      blockers: string | null
      nextWeekFocus: string | null
    },
  ) =>
    request<WeeklyReview>(`/api/reviews/weekly/${weekStart}`, {
      method: 'PUT',
      data: payload,
    }),

  trends: (days: number) => request<Trends>(`/api/statistics/trends?days=${days}`),

  restDay: (date: string) => request<RestDay>(`/api/rest-days/${date}`),
  enableRestDay: (date: string, note?: string | null) =>
    request<RestDay>(`/api/rest-days/${date}`, {
      method: 'PUT',
      data: { note: note ?? null },
    }),
  disableRestDay: (date: string) =>
    request<RestDay>(`/api/rest-days/${date}`, { method: 'DELETE' }),

  aiStatus: () => request<AiStatus>('/api/ai/status'),
  aiCaptureParse: (input: string) =>
    request<CaptureParseResponse>('/api/ai/capture-parse', {
      method: 'POST',
      data: { input },
      timeout: AI_REQUEST_TIMEOUT_MS,
    }),
  aiUnstuck: (taskId: number, userNote?: string) =>
    request<UnstuckResponse>(`/api/ai/tasks/${taskId}/unstuck`, {
      method: 'POST',
      data: { userNote: userNote ?? null },
      timeout: AI_REQUEST_TIMEOUT_MS,
    }),
  streamDailyReview: (date: string, callbacks: StreamCallbacks) =>
    streamReviewSse('/api/ai/reviews/daily/stream', date, callbacks),
  streamWeeklyReview: (date: string, callbacks: StreamCallbacks) =>
    streamReviewSse('/api/ai/reviews/weekly/stream', date, callbacks),
  getMorningBriefing: (date?: string) => {
    const query = date ? `?date=${encodeURIComponent(date)}` : ''
    return request<MorningBriefing>(`/api/ai/morning-briefing${query}`)
  },
  generateMorningBriefing: (date?: string, forceRefresh = false) =>
    request<MorningBriefing>('/api/ai/morning-briefing', {
      method: 'POST',
      data: { date: date ?? null, forceRefresh },
      timeout: AI_REQUEST_TIMEOUT_MS,
    }),
  transcribeVoice: (source: Blob | string, filename = 'voice.mp3') =>
    uploadAudio<VoiceTranscribeResponse>('/api/ai/transcribe', source, filename),
}
