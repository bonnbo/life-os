/**
 * AI integration contracts.
 *
 * Every AI feature talks to an `AIProvider`. v1 ships a local, rule-based
 * provider (no network, no data leaves the device). An LLM-backed provider
 * can be added later by implementing the same interface – see ai/README.md.
 */
import type { GoalHealth, HealthSummary, SleepEnergyInsight } from '@/lib/analytics'
import type { LocalDate } from '@/lib/date'
import type { Priority, TaskStatus } from '@/domain/schemas'

/** Compact, privacy-conscious snapshot of the user's life data for a period. */
export interface LifeContext {
  generatedAt: string
  timeZone: string
  today: LocalDate
  nowTime: string
  period: { from: LocalDate; to: LocalDate }
  previousPeriod: { from: LocalDate; to: LocalDate }
  tasks: {
    total: number
    done: number
    rate: number | null
    previousRate: number | null
    overdue: number
    todayOpen: number
    open: ContextTask[]
  }
  habits: {
    name: string
    rate14: number | null
    currentStreak: number
    bestStreak: number
    doneToday: boolean
    scheduledToday: boolean
  }[]
  goals: {
    id: string
    title: string
    progress: number
    health: GoalHealth
    daysLeft: number | null
  }[]
  health: HealthSummary
  previousHealth: HealthSummary
  sleepEnergy: SleepEnergyInsight
  checkedInHealthToday: boolean
}

export interface ContextTask {
  id: string
  title: string
  priority: Priority
  status: TaskStatus
  date: LocalDate | null
  startTime: string | null
  endTime: string | null
  goalLinked: boolean
}

export type InsightKind = 'coach' | 'behavior' | 'priority' | 'schedule' | 'weekly_summary' | 'health'

export interface Insight {
  id: string
  kind: InsightKind
  tone: 'positive' | 'info' | 'warning'
  title: string
  body: string
  action?: { label: string; to: string }
}

export interface PrioritizedTask {
  taskId: string
  score: number
  reasons: string[]
}

export interface ScheduleSuggestion {
  taskId: string
  title: string
  startTime: string
  endTime: string
}

export interface AIProvider {
  readonly id: string
  readonly name: string
  /** true if the provider runs without network (no data leaves the device) */
  readonly local: boolean
  generateInsights(ctx: LifeContext): Promise<Insight[]>
  prioritizeTasks(ctx: LifeContext): Promise<PrioritizedTask[]>
  suggestSchedule(ctx: LifeContext, opts?: { dayStart?: string; dayEnd?: string }): Promise<ScheduleSuggestion[]>
  summarizeWeek(ctx: LifeContext): Promise<{ highlights: string[]; improvements: string[] }>
}
