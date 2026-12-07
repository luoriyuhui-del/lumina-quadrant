export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
export type Quadrant = 'Q1' | 'Q2' | 'Q3' | 'Q4'

export interface AuthUser {
  id: number
  username: string
  displayName?: string
  demo?: boolean
  token?: string | null
}

export interface Subtask {
  id: string
  title: string
  done: boolean
  order: number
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
  subtasks: Subtask[]
  estimateMinutes: number | null
  tags: string[]
  order: number
  status: TaskStatus
  postponeCount?: number
  startedAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateTaskPayload {
  title: string
  notes?: string | null
  firstStep?: string | null
  important: boolean
  urgent: boolean
  plannedDate: string | null
  estimateMinutes?: number | null
  subtasks?: Subtask[]
  tags?: string[]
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
  focusMinutes?: number
}

export interface DailyReview {
  date: string
  exists: boolean
  wentWell: string | null
  obstacles: string | null
  tomorrowImprovement: string | null
  updatedAt: string | null
  statistics: DailyStatistics
}

export interface WeeklyStatistics {
  plannedCount: number
  completedCount: number
  completionRate: number | null
  quadrantBreakdown: Record<Quadrant, number>
  totalFocusMinutes: number
  reviewedDays: number
}

export interface WeeklyReview {
  weekStart: string
  weekEnd: string
  exists: boolean
  highlights: string | null
  blockers: string | null
  nextWeekFocus: string | null
  updatedAt: string | null
  statistics: WeeklyStatistics
}

export interface RestDay {
  date: string
  active: boolean
  note: string | null
  createdAt: string | null
}

export interface FlowWindowSlot {
  key: string
  label: string
  rangeLabel: string
  focusMinutes: number
  completedCount: number
  q2CompletedCount: number
  score: number
}

export interface FlowWindowProfile {
  unlocked: boolean
  sampleCount: number
  requiredSamples: number
  bestWindowKey: string | null
  bestWindowLabel: string | null
  insight: string
  slots: FlowWindowSlot[]
}

export interface TrendDay extends DailyStatistics {
  date: string
  importantCompletionRatio: number | null
  reviewed: boolean
  restDay?: boolean
}

export interface Trends {
  days: number
  startDate: string
  endDate: string
  totalFocusMinutes?: number
  quadrantBreakdown?: Record<Quadrant, number>
  flowProfile?: FlowWindowProfile | null
  items: TrendDay[]
}

export interface AiStatus {
  enabled: boolean
  engineMode: 'LIVE' | 'DEMO_FALLBACK' | 'DISABLED'
  provider: string
  model: string
  hourlyLimit: number
  remainingQuota: number
  sttConfigured?: boolean
}

export type MorningBriefingTier =
  | 'REST_DAY'
  | 'QUIET_YESTERDAY'
  | 'ACTIVE_RHYTHM'

export interface MorningBriefingItem {
  taskId: number
  title: string
  quadrant: Quadrant
  firstStep: string | null
  reason: string
}

export interface MorningDeferItem {
  taskId: number
  title: string
  quadrant: Quadrant
  action: 'POSTPONE_TOMORROW' | 'MOVE_Q4'
  reason: string
}

export interface MorningBriefing {
  exists: boolean
  date: string
  tier: MorningBriefingTier | null
  headline: string | null
  yesterdaySummary: string | null
  focusItems: MorningBriefingItem[]
  deferItems: MorningDeferItem[]
  engineMode: 'LIVE' | 'DEMO_FALLBACK' | null
  model: string | null
  generatedAt: string | null
}

export interface VoiceTranscribeResponse {
  text: string
  provider: string
  model: string
  durationMs: number
}

export interface ParsedTaskDraft {
  title: string
  quadrant: Quadrant
  rationale: string
  plannedDate: string | null
  estimateMinutes: number | null
  firstStep: string
  subtasks: string[]
  tags: string[]
}

export interface CaptureParseResponse {
  items: ParsedTaskDraft[]
  engineMode: 'LIVE' | 'DEMO_FALLBACK'
  model: string
  disclaimer: string
}

export type StrategicAction = 'KEEP' | 'MOVE_Q2' | 'MOVE_Q4' | 'POSTPONE' | 'CANCEL'

export interface UnstuckResponse {
  diagnosis: string
  microSteps: string[]
  suggestedSubtasks: string[]
  strategicAction: StrategicAction
  strategicReason: string
  engineMode: 'LIVE' | 'DEMO_FALLBACK'
  model: string
}

export interface SuggestedActionTask {
  title: string
  quadrant: Quadrant
  firstStep: string
  estimateMinutes: number | null
}

export interface ReviewDraftResult {
  mode: 'daily' | 'weekly'
  periodLabel: string
  sections: Record<string, string>
  suggestedTasks: SuggestedActionTask[]
  engineMode: 'LIVE' | 'DEMO_FALLBACK'
  model: string
}

export interface ReviewStreamMeta {
  engineMode: 'LIVE' | 'DEMO_FALLBACK'
  model: string
  period: string
}
