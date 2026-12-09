export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
export type Quadrant = 'Q1' | 'Q2' | 'Q3' | 'Q4'
export type RepeatFrequency = 'never' | 'daily' | 'weekly' | 'monthly'
export type ReminderPreset = 'off' | '15m' | '30m' | '1h' | '2h' | '1d'
export type DuePreset = 'none' | 'today' | 'this_week' | 'next_week' | 'exact'

export interface AiEngineSummary {
  engineMode: 'LIVE' | 'DEMO_FALLBACK' | 'DISABLED'
  model: string
  sttConfigured?: boolean
}

export interface User {
  id: number
  username: string
  displayName?: string
  demo?: boolean
  aiEngine?: AiEngineSummary | null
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
  postponeCount?: number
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

export type CreateTaskPayload = Partial<TaskInput> &
  Pick<TaskInput, 'title' | 'notes' | 'important' | 'urgent' | 'plannedDate'>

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

export interface TodayDashboard {
  date: string
  today: TodayTasks
  fallbackCandidates: Task[]
  recentCompleted: Task[]
  trends7d: Trends | null
  yesterdayReview: Review | null
  restDay: RestDay | null
  morningBriefing: MorningBriefing | null
}

export interface DailyStatistics {
  plannedCount: number
  completedCount: number
  completionRate: number | null
  importantCompletedCount: number
  overdueCount: number
  focusMinutes?: number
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
  restDay?: RestDay | null
}

export interface ReviewInput {
  wentWell: string | null
  obstacles: string | null
  tomorrowImprovement: string | null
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
  createdAt: string | null
  updatedAt: string | null
  statistics: WeeklyStatistics
}

export interface WeeklyReviewInput {
  highlights: string | null
  blockers: string | null
  nextWeekFocus: string | null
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

export interface HeatmapDay {
  date: string
  completedCount: number
  reviewed: boolean
  restDay: boolean
}

export interface Heatmap {
  days: number
  startDate: string
  endDate: string
  items: HeatmapDay[]
}

export interface FocusSessionInput {
  taskId: number | null
  mode: 'warmup' | 'focus' | 'long'
  plannedSeconds: number
  actualSeconds: number
  completed: boolean
  startedAt?: string
  endedAt?: string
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

export interface ReviewStreamCallbacks {
  onMeta?: (meta: ReviewStreamMeta) => void
  onDelta?: (section: string, text: string) => void
  onDone?: (result: ReviewDraftResult) => void
  signal?: AbortSignal
}
