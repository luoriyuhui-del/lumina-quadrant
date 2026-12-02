export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
export type Quadrant = 'Q1' | 'Q2' | 'Q3' | 'Q4'
export type RepeatFrequency = 'never' | 'daily' | 'weekly' | 'monthly'
export type ReminderPreset = 'off' | '15m' | '30m' | '1h' | '2h' | '1d'
export type DuePreset = 'none' | 'today' | 'this_week' | 'next_week' | 'exact'

export interface User {
  id: number
  username: string
}

export interface Subtask {
  id: string
  title: string
  done: boolean
  order: number
}

export interface RepeatDetails {
  freq: RepeatFrequency
  rrule: null
}

export interface ReminderDetails {
  preset: ReminderPreset
  minutesBefore: number | null
  notifyAt: string | null
}

export interface DueDetails {
  preset: DuePreset
  date: string | null
  at: string | null
}

export interface Task {
  id: number
  title: string
  notes: string | null
  firstStep: string | null
  important: boolean
  urgent: boolean
  quadrant: Quadrant
  plannedDate: string | null
  repeat: RepeatDetails
  subtasks: Subtask[]
  estimateMinutes: number | null
  reminder: ReminderDetails
  due: DueDetails
  tags: string[]
  dependsOn: number[]
  order: number
  status: TaskStatus
  startedAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface TaskInput {
  title: string
  notes: string | null
  firstStep: string | null
  important: boolean
  urgent: boolean
  plannedDate: string | null
  repeat: RepeatDetails
  subtasks: Subtask[]
  estimateMinutes: number | null
  reminder: ReminderDetails
  due: DueDetails
  tags: string[]
  dependsOn: number[]
}

export interface MoveTaskInput {
  quadrant: Quadrant
  beforeTaskId: number | null
  afterTaskId: number | null
}

export interface TodayTasks {
  overdue: Task[]
  today: Task[]
  completedToday: Task[]
}

export interface DailyStatistics {
  plannedCount: number
  completedCount: number
  completionRate: number | null
  importantCompletedCount: number
  overdueCount: number
}

export interface Review {
  date: string
  exists: boolean
  wentWell: string | null
  obstacles: string | null
  tomorrowImprovement: string | null
  createdAt: string | null
  updatedAt: string | null
  statistics: DailyStatistics
}

export interface ReviewInput {
  wentWell: string | null
  obstacles: string | null
  tomorrowImprovement: string | null
}

export interface TrendDay extends DailyStatistics {
  date: string
  importantCompletionRatio: number | null
  reviewed: boolean
}

export interface Trends {
  days: number
  startDate: string
  endDate: string
  items: TrendDay[]
}
