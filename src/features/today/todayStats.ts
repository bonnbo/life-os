/** Pure helpers for the Today page (no DB access – unit-tested). */
import type { Habit, HealthLog, Task } from '@/domain/schemas'
import type { SelfCareItem, SelfCareLog, Workout } from '@/domain/life'
import { isHabitDone, isHabitScheduled, isHealthCheckedIn } from '@/lib/analytics'
import { dayOfWeek, type LocalDate } from '@/lib/date'

export interface ProgressPart {
  key: 'schedule' | 'tasks' | 'habits' | 'health'
  label: string
  done: number
  total: number
}

export interface DayProgress {
  done: number
  total: number
  /** bottom → top order of the stacked stones */
  parts: ProgressPart[]
}

const isDone = (t: Task) => t.status === 'completed'

/**
 * One day's completion across areas:
 * timed tasks (schedule), untimed tasks, scheduled habits and the health check-in.
 */
export function dayProgress(
  d: LocalDate,
  tasks: Task[],
  habits: Habit[],
  idx: Map<string, number>,
  health?: HealthLog,
  care: { done: number; total: number } = { done: 0, total: 0 },
): DayProgress {
  const day = tasks.filter((t) => t.date === d)
  const timed = day.filter((t) => t.startTime)
  const untimed = day.filter((t) => !t.startTime)
  const hs = habits.filter((h) => !h.archived && isHabitScheduled(h, d))
  const parts: ProgressPart[] = [
    { key: 'schedule', label: 'ตารางเวลา', done: timed.filter(isDone).length, total: timed.length },
    { key: 'tasks', label: 'งาน', done: untimed.filter(isDone).length, total: untimed.length },
    {
      key: 'habits',
      label: care.total ? 'นิสัย & Self-care' : 'Trackers / นิสัย',
      done: hs.filter((h) => isHabitDone(h, idx, d)).length + care.done,
      total: hs.length + care.total,
    },
    { key: 'health', label: 'เช็กอินสุขภาพ', done: isHealthCheckedIn(health) ? 1 : 0, total: 1 },
  ]
  const done = parts.reduce((s, p) => s + p.done, 0)
  const total = parts.reduce((s, p) => s + p.total, 0)
  return { done, total, parts }
}

export interface CategoryGroup {
  name: string
  tasks: Task[]
  done: number
}

/** Group a day's tasks by category, biggest group first. */
export function groupByCategory(tasks: Task[]): CategoryGroup[] {
  const m = new Map<string, Task[]>()
  for (const t of tasks) {
    const k = t.category.trim() || 'ทั่วไป'
    m.set(k, [...(m.get(k) ?? []), t])
  }
  return [...m.entries()]
    .map(([name, ts]) => ({
      name,
      tasks: [...ts].sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || (a.startTime ?? '99').localeCompare(b.startTime ?? '99')),
      done: ts.filter(isDone).length,
    }))
    .sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name, 'th'))
}

/* ---------------- Self-care ---------------- */

export interface SelfCareDay {
  done: number
  total: number
  groups: { name: string; done: number; total: number }[]
}

export function isCareScheduled(i: SelfCareItem, d: LocalDate) {
  return !i.archived && i.days.includes(dayOfWeek(d))
}

/** Self-care completion for one day, per routine group (in item order). */
export function selfCareStats(items: SelfCareItem[], logs: SelfCareLog[], d: LocalDate): SelfCareDay {
  const doneIds = new Set(logs.filter((l) => l.date === d).map((l) => l.itemId))
  const groups = new Map<string, { name: string; done: number; total: number }>()
  for (const i of [...items].sort((a, b) => a.order - b.order)) {
    if (!isCareScheduled(i, d)) continue
    const g = groups.get(i.group) ?? { name: i.group, done: 0, total: 0 }
    g.total++
    if (doneIds.has(i.id)) g.done++
    groups.set(i.group, g)
  }
  const list = [...groups.values()]
  return { done: list.reduce((s, g) => s + g.done, 0), total: list.reduce((s, g) => s + g.total, 0), groups: list }
}

/* ---------------- Area cards (Today) ---------------- */

export const FITNESS_GOAL_MINUTES = 30
export const WORK_CATEGORY = 'งาน'

export interface AreaCardData {
  key: string
  title: string
  value: number
  sub: string
  lines: { id: string; text: string; right?: string; done?: boolean }[]
  to: string
}

/**
 * Up to three cards: the main task category (งาน first), Fitness (if any workout
 * that day) and Self-care (if routines exist); free slots fall back to other task categories.
 */
export function areaCards({ tasks, workouts, care }: { tasks: Task[]; workouts: Workout[]; care: SelfCareDay }): AreaCardData[] {
  const groups = groupByCategory(tasks)
  const work = groups.find((g) => g.name === WORK_CATEGORY) ?? groups[0]
  const taskCard = (g: CategoryGroup): AreaCardData => ({
    key: `cat:${g.name}`,
    title: g.name,
    value: g.done / g.tasks.length,
    sub: `เสร็จ ${g.done} จาก ${g.tasks.length}`,
    lines: g.tasks.map((t) => ({ id: t.id, text: t.title, right: t.startTime ?? undefined, done: isDone(t) })),
    to: g.name === WORK_CATEGORY ? '/work' : '/planner?view=day',
  })
  const out: AreaCardData[] = []
  if (work) out.push(taskCard(work))
  if (workouts.length) {
    const minutes = workouts.reduce((s, w) => s + w.minutes, 0)
    out.push({
      key: 'fitness',
      title: 'Fitness',
      value: Math.min(1, minutes / FITNESS_GOAL_MINUTES),
      sub: `${workouts.length} รายการ · ${minutes} นาที`,
      lines: [...workouts]
        .sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'))
        .map((w) => ({ id: w.id, text: w.type, right: `${w.time ? `${w.time} · ` : ''}${w.minutes} นาที` })),
      to: '/fitness',
    })
  }
  if (care.total) {
    out.push({
      key: 'selfcare',
      title: 'Self-care',
      value: care.done / care.total,
      sub: `เสร็จ ${care.done} จาก ${care.total}`,
      lines: care.groups.map((g) => ({ id: g.name, text: g.name, right: `${g.done}/${g.total}`, done: g.done === g.total })),
      to: '/selfcare',
    })
  }
  for (const g of groups) {
    if (out.length >= 3) break
    if (g !== work) out.push(taskCard(g))
  }
  return out.slice(0, 3)
}
