/**
 * Recurring tasks.
 *
 * A `Recurrence` is a rule; concrete `Task`s are materialised for the next
 * HORIZON_DAYS so they show up in every planner view and analytics.
 * Each generated task carries `seriesId` + `seriesDate` – dedupe key – so
 * running the generator repeatedly is always safe. Deleting a generated
 * task records an exception so it is never recreated.
 */
import { db } from '@/db/db'
import { RecurrenceSchema, TaskSchema, type Recurrence } from '@/domain/schemas'
import { addDays, maxDate, minDate, nowISO, today as todayFn } from '@/lib/date'
import { occurrencesBetween } from '@/lib/recurrence'
import { buildEntity, mergeEntity, NotFoundError } from './core'

export const HORIZON_DAYS = 30

export type RecurrenceInput = Partial<Omit<Recurrence, 'id' | 'createdAt' | 'updatedAt'>> & { title: string; startDate: string }

/** Create missing task instances for one rule. Returns number created. */
export async function materialize(ruleId: string, ref: string = todayFn()): Promise<number> {
  return db.transaction('rw', db.recurrences, db.tasks, async () => {
    const r = await db.recurrences.get(ruleId)
    if (!r || !r.active) return 0
    // never backfill the past: start at today (or the rule start if later)
    const from = maxDate(maxDate(r.startDate, ref), r.generatedThrough ? addDays(r.generatedThrough, 1) : r.startDate)
    const horizon = addDays(ref, HORIZON_DAYS)
    const to = r.endDate ? minDate(r.endDate, horizon) : horizon
    if (from > to) return 0
    const dates = occurrencesBetween(r, from, to)
    const existing = new Set((await db.tasks.where('seriesId').equals(r.id).toArray()).map((t) => t.seriesDate))
    const fresh = dates
      .filter((d) => !existing.has(d))
      .map((d) =>
        buildEntity(TaskSchema, {
          // deterministic id → the same instance generated on two synced devices is one row
          id: `${r.id}~${d}`,
          title: r.title,
          notes: r.notes,
          priority: r.priority,
          category: r.category,
          goalId: r.goalId,
          date: d,
          startTime: r.startTime,
          endTime: r.endTime,
          status: 'pending',
          seriesId: r.id,
          seriesDate: d,
        }),
      )
    if (fresh.length) await db.tasks.bulkAdd(fresh)
    await db.recurrences.update(r.id, { generatedThrough: to })
    return fresh.length
  })
}

/** Run the generator for every active rule (startup + day rollover). */
export async function materializeAll(ref: string = todayFn()) {
  const rules = await db.recurrences.toArray()
  let n = 0
  for (const r of rules) if (r.active) n += await materialize(r.id, ref)
  return n
}

export async function createRecurrence(input: RecurrenceInput) {
  const rule = buildEntity(RecurrenceSchema, input)
  await db.recurrences.add(rule)
  await materialize(rule.id)
  return rule
}

/** Remove pending, not-yet-started future instances (from `fromDate`). */
async function dropFuturePending(ruleId: string, fromDate: string) {
  await db.tasks
    .where('seriesId')
    .equals(ruleId)
    .filter((t) => t.status === 'pending' && !!t.seriesDate && t.seriesDate >= fromDate)
    .delete()
}

/**
 * Update the rule. Future pending instances are regenerated from today so
 * they reflect the new settings; completed / in-progress history is kept.
 */
export async function updateRecurrence(id: string, patch: Partial<Recurrence>) {
  const ref = todayFn()
  const next = await db.transaction('rw', db.recurrences, db.tasks, async () => {
    const prev = await db.recurrences.get(id)
    if (!prev) throw new NotFoundError('งานประจำ')
    const n = mergeEntity(RecurrenceSchema, prev, { ...patch, generatedThrough: addDays(ref, -1) })
    await db.recurrences.put(n)
    await dropFuturePending(id, ref)
    return n
  })
  await materialize(id, ref)
  return next
}

export async function setRecurrenceActive(id: string, active: boolean) {
  const ref = todayFn()
  await db.transaction('rw', db.recurrences, db.tasks, async () => {
    const r = await db.recurrences.get(id)
    if (!r) throw new NotFoundError('งานประจำ')
    await db.recurrences.put({ ...r, active, generatedThrough: active ? addDays(ref, -1) : r.generatedThrough, updatedAt: nowISO() })
    // pausing keeps today's task; removes the rest of the pending future
    if (!active) await dropFuturePending(id, addDays(ref, 1))
  })
  if (active) await materialize(id, ref)
}

/** Delete the rule. Future pending instances go too; past history stays as normal tasks. */
export async function deleteRecurrence(id: string, opts: { keepFuture?: boolean } = {}) {
  const ref = todayFn()
  await db.transaction('rw', db.recurrences, db.tasks, async () => {
    if (!opts.keepFuture) await dropFuturePending(id, ref)
    await db.tasks.where('seriesId').equals(id).modify({ seriesId: null, seriesDate: null })
    await db.recurrences.delete(id)
  })
}

/** Called when a generated task is deleted, so it is not recreated. */
export async function addException(ruleId: string, date: string) {
  const r = await db.recurrences.get(ruleId)
  if (!r || r.exceptions.includes(date)) return
  await db.recurrences.put({ ...r, exceptions: [...r.exceptions, date].sort(), updatedAt: nowISO() })
}
