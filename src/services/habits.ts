import { db } from '@/db/db'
import { HabitLogSchema, HabitSchema, type Habit } from '@/domain/schemas'
import { nowISO, today } from '@/lib/date'
import { uid } from '@/lib/utils'
import { buildEntity, mergeEntity, NotFoundError, parseOrThrow } from './core'

export type HabitInput = Partial<Omit<Habit, 'id' | 'createdAt' | 'updatedAt'>> & { name: string }

export async function createHabit(input: HabitInput): Promise<Habit> {
  const maxOrder = (await db.habits.orderBy('order').last())?.order ?? 0
  const habit = buildEntity(HabitSchema, { startDate: today(), order: maxOrder + 1, ...input })
  await db.habits.add(habit)
  return habit
}

export async function updateHabit(id: string, patch: Partial<Habit>) {
  const prev = await db.habits.get(id)
  if (!prev) throw new NotFoundError('นิสัย')
  const next = mergeEntity(HabitSchema, prev, patch)
  await db.habits.put(next)
  return next
}

export async function deleteHabit(id: string) {
  await db.transaction('rw', db.habits, db.habitLogs, async () => {
    await db.habitLogs.where('habitId').equals(id).delete()
    await db.habits.delete(id)
  })
}

export async function moveHabit(id: string, direction: -1 | 1) {
  const habits = await db.habits.orderBy('order').filter((h) => !h.archived).toArray()
  const i = habits.findIndex((h) => h.id === id)
  const j = i + direction
  if (i < 0 || j < 0 || j >= habits.length) return
  const a = habits[i]
  const b = habits[j]
  await db.transaction('rw', db.habits, async () => {
    await db.habits.update(a.id, { order: b.order, updatedAt: nowISO() })
    await db.habits.update(b.id, { order: a.order, updatedAt: nowISO() })
  })
}

/** Set the check-in count for a habit on a day (0 removes the log). */
export async function setHabitCount(habitId: string, date: string, count: number) {
  const habit = await db.habits.get(habitId)
  if (!habit) throw new NotFoundError('นิสัย')
  const c = Math.max(0, Math.min(1000, Math.round(count)))
  await db.transaction('rw', db.habitLogs, async () => {
    const existing = await db.habitLogs.where('[habitId+date]').equals([habitId, date]).first()
    if (c === 0) {
      if (existing) await db.habitLogs.delete(existing.id)
      return
    }
    const now = nowISO()
    const log = parseOrThrow(HabitLogSchema, {
      id: existing?.id ?? uid(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      habitId,
      date,
      count: c,
    })
    await db.habitLogs.put(log)
  })
}

export async function getHabitCount(habitId: string, date: string) {
  return (await db.habitLogs.where('[habitId+date]').equals([habitId, date]).first())?.count ?? 0
}

/** Toggle for target=1 habits; for multi-count habits, add one (wraps back to 0 after target). */
export async function checkInHabit(habit: Habit, date: string) {
  const cur = await getHabitCount(habit.id, date)
  const next = habit.target <= 1 ? (cur >= 1 ? 0 : 1) : cur >= habit.target ? 0 : cur + 1
  await setHabitCount(habit.id, date, next)
  return next
}
