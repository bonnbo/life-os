/** Pure helpers for the Today page (no DB access – unit-tested). */
import type { Habit, HealthLog, Task } from '@/domain/schemas'
import { isHabitDone, isHabitScheduled } from '@/lib/analytics'
import type { LocalDate } from '@/lib/date'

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
export function dayProgress(d: LocalDate, tasks: Task[], habits: Habit[], idx: Map<string, number>, health?: HealthLog): DayProgress {
  const day = tasks.filter((t) => t.date === d)
  const timed = day.filter((t) => t.startTime)
  const untimed = day.filter((t) => !t.startTime)
  const hs = habits.filter((h) => !h.archived && isHabitScheduled(h, d))
  const parts: ProgressPart[] = [
    { key: 'schedule', label: 'ตารางเวลา', done: timed.filter(isDone).length, total: timed.length },
    { key: 'tasks', label: 'งาน', done: untimed.filter(isDone).length, total: untimed.length },
    { key: 'habits', label: 'Trackers / นิสัย', done: hs.filter((h) => isHabitDone(h, idx, d)).length, total: hs.length },
    { key: 'health', label: 'เช็กอินสุขภาพ', done: health ? 1 : 0, total: 1 },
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
