import type {
  Review,
  ReviewInput,
  Task,
  TaskInput,
  MoveTaskInput,
  TaskStatus,
  TodayTasks,
  Trends,
  User,
  Quadrant,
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

  if (response.status === 401 && !path.endsWith('/auth/login')) {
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

export const api = {
  me: () => request<User>('/api/auth/me'),
  login: (username: string, password: string) =>
    request<User>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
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
  createTask: (
    input: Partial<TaskInput> &
      Pick<
        TaskInput,
        'title' | 'notes' | 'important' | 'urgent' | 'plannedDate'
      >,
  ) =>
    request<Task>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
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
    action: 'start' | 'complete' | 'cancel' | 'postpone',
  ) => request<Task>(`/api/tasks/${id}/${action}`, { method: 'POST' }),
  review: (date: string) => request<Review>(`/api/reviews/${date}`),
  saveReview: (date: string, input: ReviewInput) =>
    request<Review>(`/api/reviews/${date}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  trends: (days: number) =>
    request<Trends>(`/api/statistics/trends?days=${days}`),
}
