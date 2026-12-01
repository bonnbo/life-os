import { db } from '@/db/db'
import type { Goal, Habit, HabitLog, HealthLog, Milestone, Task } from '@/domain/schemas'
import {
  goalPace,
  habitCompletion,
  habitStreak,
  healthSummary,
  isHabitDone,
  isHabitScheduled,
  isOverdue,
  logIndex,
  sleepEnergyRelation,
  taskCompletion,
} from '@/lib/analytics'
import { addDays, getTimeZone, nowISO, nowTime, today, type LocalDate } from '@/lib/date'
import type { LifeContext } from './types'

export interface LifeData {
  tasks: Task[]
  habits: Habit[]
  habitLogs: HabitLog[]
  goals: Goal[]
  milestones: Milestone[]
  healthLogs: HealthLog[]
}

export async function loadLifeData(): Promise<LifeData> {
  const [tasks, habits, habitLogs, goals, milestones, healthLogs] = await Promise.all([
    db.tasks.toArray(),
    db.habits.filter((h) => !h.archived).toArray(),
    db.habitLogs.toArray(),
    db.goals.toArray(),
    db.milestones.toArray(),
    db.healthLogs.toArray(),
  ])
  return { tasks, habits, habitLogs, goals, milestones, healthLogs }
}

/**
 * Build the context for a period (defaults to the 7 days ending today).
 * Pure given `data` – easy to test and safe to serialise for an LLM.
 */
export function buildLifeContext(
  data: LifeData,
  opts: { from?: LocalDate; to?: LocalDate; ref?: LocalDate } = {},
): LifeContext {
  const ref = opts.ref ?? today()
  const to = opts.to ?? ref
  const from = opts.from ?? addDays(to, -6)
  const len = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
  const prevTo = addDays(from, -1)
  const prevFrom = addDays(prevTo, -(len - 1))
  const idx = logIndex(data.habitLogs)
  const tc = taskCompletion(data.tasks, from, to)
  const prev = taskCompletion(data.tasks, prevFrom, prevTo)
  const open = data.tasks.filter((t) => t.status !== 'completed')

  return {
    generatedAt: nowISO(),
    timeZone: getTimeZone(),
    today: ref,
    nowTime: nowTime(),
    period: { from, to },
    previousPeriod: { from: prevFrom, to: prevTo },
    tasks: {
      total: tc.total,
      done: tc.done,
      rate: tc.rate,
      previousRate: prev.rate,
      overdue: open.filter((t) => isOverdue(t, ref)).length,
      todayOpen: open.filter((t) => t.date === ref).length,
      open: open.map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        status: t.status,
        date: t.date,
        startTime: t.startTime,
        endTime: t.endTime,
        goalLinked: !!t.goalId,
      })),
    },
    habits: data.habits.map((h) => {
      const s = habitStreak(h, idx, ref)
      return {
        name: h.name,
        rate14: habitCompletion(h, idx, addDays(ref, -13), ref).rate,
        currentStreak: s.current,
        bestStreak: s.best,
        doneToday: isHabitDone(h, idx, ref),
        scheduledToday: isHabitScheduled(h, ref),
      }
    }),
    goals: data.goals
      .filter((g) => g.status === 'active')
      .map((g) => {
        const p = goalPace(g, data.milestones, ref)
        return { id: g.id, title: g.title, progress: p.progress, health: p.health, daysLeft: p.daysLeft }
      }),
    health: healthSummary(data.healthLogs, from, to),
    previousHealth: healthSummary(data.healthLogs, prevFrom, prevTo),
    sleepEnergy: sleepEnergyRelation(data.healthLogs.filter((l) => l.date >= addDays(ref, -59))),
    checkedInHealthToday: data.healthLogs.some((l) => l.date === ref),
  }
}
