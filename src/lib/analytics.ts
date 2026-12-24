/**
 * Pure analytics functions – no DB access, fully unit-tested.
 */
import type { Goal, Habit, HabitLog, HealthLog, Milestone, Task } from '@/domain/schemas'
import { addDays, dayOfWeek, diffDays, eachDay, maxDate, type LocalDate } from './date'
import { avg, clamp } from './utils'

/* ======================= Tasks ======================= */

export function tasksOnDate(tasks: Task[], d: LocalDate) {
  return tasks.filter((t) => t.date === d)
}

export function isOverdue(t: Task, ref: LocalDate) {
  return t.status !== 'completed' && !!t.date && t.date < ref
}

export const PRIORITY_RANK = { high: 0, medium: 1, low: 2 } as const
const STATUS_RANK = { in_progress: 0, pending: 1, completed: 2 } as const

/** Sort: status (open first) → time → priority → title. */
export function sortTasks(tasks: Task[]) {
  return [...tasks].sort(
    (a, b) =>
      STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
      (a.date ?? '9999').localeCompare(b.date ?? '9999') ||
      (a.startTime ?? '99').localeCompare(b.startTime ?? '99') ||
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
      a.title.localeCompare(b.title, 'th'),
  )
}

export interface CompletionStat {
  total: number
  done: number
  rate: number | null
}

/** Completion rate for tasks scheduled within [from, to]. */
export function taskCompletion(tasks: Task[], from: LocalDate, to: LocalDate): CompletionStat {
  const scoped = tasks.filter((t) => t.date && t.date >= from && t.date <= to)
  const done = scoped.filter((t) => t.status === 'completed').length
  return { total: scoped.length, done, rate: scoped.length ? done / scoped.length : null }
}

/* ======================= Habits ======================= */

export function isHabitScheduled(h: Habit, d: LocalDate) {
  return d >= h.startDate && h.days.includes(dayOfWeek(d))
}

export function logIndex(logs: HabitLog[]) {
  const m = new Map<string, number>()
  for (const l of logs) m.set(`${l.habitId}|${l.date}`, l.count)
  return m
}

export function habitCount(index: Map<string, number>, habitId: string, d: LocalDate) {
  return index.get(`${habitId}|${d}`) ?? 0
}

export function isHabitDone(h: Habit, index: Map<string, number>, d: LocalDate) {
  return habitCount(index, h.id, d) >= h.target
}

export interface StreakResult {
  current: number
  best: number
}

/**
 * Streaks count consecutive *scheduled* days that were completed.
 * Unscheduled days are skipped (don't break a streak). Today not yet done
 * doesn't break the current streak either – the day isn't over.
 */
export function habitStreak(h: Habit, index: Map<string, number>, ref: LocalDate): StreakResult {
  if (ref < h.startDate) return { current: 0, best: 0 }
  const days = eachDay(h.startDate, ref)
  let best = 0
  let run = 0
  for (const d of days) {
    if (!isHabitScheduled(h, d)) continue
    if (isHabitDone(h, index, d)) {
      run++
      best = Math.max(best, run)
    } else if (d !== ref) {
      run = 0
    }
  }
  return { current: run, best }
}

/** Completion over scheduled days in range (clipped to habit start and ref). */
export function habitCompletion(
  h: Habit,
  index: Map<string, number>,
  from: LocalDate,
  to: LocalDate,
): CompletionStat {
  const start = maxDate(from, h.startDate)
  if (start > to) return { total: 0, done: 0, rate: null }
  let total = 0
  let done = 0
  for (const d of eachDay(start, to)) {
    if (!isHabitScheduled(h, d)) continue
    total++
    if (isHabitDone(h, index, d)) done++
  }
  return { total, done, rate: total ? done / total : null }
}

/** Aggregate across habits per day: share of scheduled habits completed. */
export function dailyHabitRates(habits: Habit[], index: Map<string, number>, from: LocalDate, to: LocalDate) {
  return eachDay(from, to).map((d) => {
    const scheduled = habits.filter((h) => isHabitScheduled(h, d))
    const done = scheduled.filter((h) => isHabitDone(h, index, d)).length
    return { date: d, scheduled: scheduled.length, done, rate: scheduled.length ? done / scheduled.length : null }
  })
}

/* ======================= Goals ======================= */

export function goalProgress(g: Goal, milestones: Milestone[]): number {
  if (g.status === 'completed') return 1
  if (g.progressMode === 'numeric') {
    if (g.targetValue === null || g.targetValue === g.startValue) return 0
    return clamp((g.currentValue - g.startValue) / (g.targetValue - g.startValue), 0, 1)
  }
  const ms = milestones.filter((m) => m.goalId === g.id)
  if (!ms.length) return 0
  return ms.filter((m) => m.done).length / ms.length
}

export type GoalHealth = 'completed' | 'on_track' | 'at_risk' | 'behind' | 'overdue' | 'no_deadline' | 'inactive'

export interface GoalPace {
  health: GoalHealth
  progress: number
  expected: number | null
  daysLeft: number | null
  /** progress - expected (negative = behind schedule) */
  gap: number | null
}

/**
 * Compare actual progress with linear expected progress between start and deadline.
 *  gap ≥ -0.10 → on track · -0.25 ≤ gap < -0.10 → at risk · gap < -0.25 → behind
 */
export function goalPace(g: Goal, milestones: Milestone[], ref: LocalDate): GoalPace {
  const progress = goalProgress(g, milestones)
  if (g.status === 'completed') return { health: 'completed', progress: 1, expected: null, daysLeft: null, gap: null }
  if (g.status !== 'active') return { health: 'inactive', progress, expected: null, daysLeft: null, gap: null }
  if (!g.deadline) return { health: 'no_deadline', progress, expected: null, daysLeft: null, gap: null }
  const daysLeft = diffDays(ref, g.deadline)
  if (daysLeft < 0 && progress < 1) return { health: 'overdue', progress, expected: 1, daysLeft, gap: progress - 1 }
  const span = Math.max(1, diffDays(g.startDate, g.deadline))
  const elapsed = clamp(diffDays(g.startDate, ref), 0, span)
  const expected = elapsed / span
  const gap = progress - expected
  const health: GoalHealth = gap >= -0.1 ? 'on_track' : gap >= -0.25 ? 'at_risk' : 'behind'
  return { health, progress, expected, daysLeft, gap }
}

/* ======================= Health ======================= */

export interface HealthSummary {
  days: number
  sleepHours: number | null
  sleepQuality: number | null
  energy: number | null
  focus: number | null
  mentalFatigue: number | null
  exerciseMinutes: number
  exerciseDays: number
  weightChange: number | null
}

export function healthSummary(logs: HealthLog[], from: LocalDate, to: LocalDate): HealthSummary {
  const r = logs.filter((l) => l.date >= from && l.date <= to).sort((a, b) => a.date.localeCompare(b.date))
  const pick = (k: keyof HealthLog) => avg(r.map((l) => l[k]).filter((v): v is number => typeof v === 'number'))
  const weights = r.filter((l) => l.weight !== null)
  return {
    days: r.length,
    sleepHours: pick('sleepHours'),
    sleepQuality: pick('sleepQuality'),
    energy: pick('energy'),
    focus: pick('focus'),
    mentalFatigue: pick('mentalFatigue'),
    exerciseMinutes: r.reduce((s, l) => s + (l.exerciseMinutes ?? 0), 0),
    exerciseDays: r.filter((l) => (l.exerciseMinutes ?? 0) > 0).length,
    weightChange: weights.length >= 2 ? weights.at(-1)!.weight! - weights[0].weight! : null,
  }
}

/** Pearson correlation coefficient. Returns null when n < 3 or no variance. */
export function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length)
  if (n < 3) return null
  const mx = xs.slice(0, n).reduce((a, b) => a + b, 0) / n
  const my = ys.slice(0, n).reduce((a, b) => a + b, 0) / n
  let num = 0
  let dx = 0
  let dy = 0
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx
    const b = ys[i] - my
    num += a * b
    dx += a * a
    dy += b * b
  }
  if (dx === 0 || dy === 0) return null
  return num / Math.sqrt(dx * dy)
}

export interface SleepEnergyInsight {
  n: number
  r: number | null
  strength: 'none' | 'weak' | 'moderate' | 'strong' | 'insufficient'
  energyWhenGoodSleep: number | null
  energyWhenShortSleep: number | null
  threshold: number
}

/** Relationship between sleep hours and same-day energy (descriptive only). */
export function sleepEnergyRelation(logs: HealthLog[], threshold = 7): SleepEnergyInsight {
  const pairs = logs.filter((l) => l.sleepHours !== null && l.energy !== null)
  const r = pearson(
    pairs.map((p) => p.sleepHours!),
    pairs.map((p) => p.energy!),
  )
  const good = avg(pairs.filter((p) => p.sleepHours! >= threshold).map((p) => p.energy!))
  const short = avg(pairs.filter((p) => p.sleepHours! < threshold).map((p) => p.energy!))
  let strength: SleepEnergyInsight['strength'] = 'insufficient'
  if (pairs.length >= 5 && r !== null) {
    const a = Math.abs(r)
    strength = a < 0.2 ? 'none' : a < 0.4 ? 'weak' : a < 0.7 ? 'moderate' : 'strong'
  }
  return { n: pairs.length, r, strength, energyWhenGoodSleep: good, energyWhenShortSleep: short, threshold }
}

/* ======================= Week helpers ======================= */

export function weekDays(weekStart: LocalDate) {
  return eachDay(weekStart, addDays(weekStart, 6))
}

/** A health log counts as a check-in only when some health metric was entered (a mood alone does not). */
export function isHealthCheckedIn(l: HealthLog | null | undefined): boolean {
  if (!l) return false
  return (
    [l.sleepHours, l.sleepQuality, l.energy, l.focus, l.mentalFatigue, l.weight, l.exerciseMinutes, l.restMinutes].some((v) => v != null) ||
    !!l.exerciseType ||
    !!l.notes
  )
}
