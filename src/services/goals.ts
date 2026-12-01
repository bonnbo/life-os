import { db } from '@/db/db'
import { GoalLogSchema, GoalSchema, MilestoneSchema, type Goal, type Milestone } from '@/domain/schemas'
import { nowISO, today } from '@/lib/date'
import { buildEntity, mergeEntity, NotFoundError } from './core'

export type GoalInput = Partial<Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>> & { title: string }

function withCompletion(patch: Partial<Goal>, prev?: Goal): Partial<Goal> {
  if (patch.status === undefined) return patch
  if (patch.status === 'completed') return { ...patch, completedAt: prev?.completedAt ?? nowISO() }
  return { ...patch, completedAt: null }
}

export async function createGoal(input: GoalInput, milestoneTitles: string[] = []) {
  const goal = buildEntity(GoalSchema, withCompletion({ startDate: today(), ...input }))
  const milestones = milestoneTitles
    .map((t) => t.trim())
    .filter(Boolean)
    .map((title, i) => buildEntity(MilestoneSchema, { goalId: goal.id, title, order: i }))
  await db.transaction('rw', db.goals, db.milestones, async () => {
    await db.goals.add(goal)
    if (milestones.length) await db.milestones.bulkAdd(milestones)
  })
  return goal
}

export async function updateGoal(id: string, patch: Partial<Goal>) {
  const prev = await db.goals.get(id)
  if (!prev) throw new NotFoundError('เป้าหมาย')
  const next = mergeEntity(GoalSchema, prev, withCompletion(patch, prev))
  await db.goals.put(next)
  return next
}

export async function deleteGoal(id: string) {
  await db.transaction('rw', [db.goals, db.milestones, db.goalLogs, db.tasks], async () => {
    await db.milestones.where('goalId').equals(id).delete()
    await db.goalLogs.where('goalId').equals(id).delete()
    await db.tasks.where('goalId').equals(id).modify({ goalId: null })
    await db.goals.delete(id)
  })
}

/* ---- milestones ---- */
export async function addMilestone(goalId: string, title: string, dueDate: string | null = null) {
  if (!(await db.goals.get(goalId))) throw new NotFoundError('เป้าหมาย')
  const count = await db.milestones.where('goalId').equals(goalId).count()
  const m = buildEntity(MilestoneSchema, { goalId, title, dueDate, order: count })
  await db.milestones.add(m)
  return m
}

export async function updateMilestone(id: string, patch: Partial<Milestone>) {
  const prev = await db.milestones.get(id)
  if (!prev) throw new NotFoundError('milestone')
  const p = { ...patch }
  if (p.done !== undefined) p.doneAt = p.done ? (prev.doneAt ?? nowISO()) : null
  const next = mergeEntity(MilestoneSchema, prev, p)
  await db.milestones.put(next)
  return next
}

export function toggleMilestone(m: Milestone) {
  return updateMilestone(m.id, { done: !m.done })
}

export async function deleteMilestone(id: string) {
  await db.milestones.delete(id)
}

/* ---- progress logs ---- */
/** Record a progress entry. For numeric goals `value` updates currentValue. */
export async function logGoalProgress(goalId: string, entry: { date?: string; value?: number | null; note?: string }) {
  const goal = await db.goals.get(goalId)
  if (!goal) throw new NotFoundError('เป้าหมาย')
  const value = goal.progressMode === 'numeric' ? (entry.value ?? null) : null
  const log = buildEntity(GoalLogSchema, {
    goalId,
    date: entry.date ?? today(),
    value,
    note: entry.note ?? '',
  })
  await db.transaction('rw', db.goals, db.goalLogs, async () => {
    await db.goalLogs.add(log)
    if (value !== null) {
      // currentValue follows the most recent dated numeric entry
      const latest = (await db.goalLogs.where('goalId').equals(goalId).toArray())
        .filter((l) => l.value !== null)
        .sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)))
        .at(-1)
      if (latest) await db.goals.put(mergeEntity(GoalSchema, goal, { currentValue: latest.value! }))
    }
  })
  return log
}

export async function deleteGoalLog(id: string) {
  const log = await db.goalLogs.get(id)
  if (!log) return
  await db.transaction('rw', db.goals, db.goalLogs, async () => {
    await db.goalLogs.delete(id)
    const goal = await db.goals.get(log.goalId)
    if (!goal || goal.progressMode !== 'numeric' || log.value === null) return
    const latest = (await db.goalLogs.where('goalId').equals(goal.id).toArray())
      .filter((l) => l.value !== null)
      .sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)))
      .at(-1)
    await db.goals.put(mergeEntity(GoalSchema, goal, { currentValue: latest?.value ?? goal.startValue }))
  })
}
