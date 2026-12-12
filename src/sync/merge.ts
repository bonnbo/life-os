/**
 * Pure merge logic for device ↔ Google Drive sync (no I/O, unit tested).
 *
 * Rules
 *  - rows are matched by id, and also by a natural key (e.g. one habit log
 *    per habit per day) so the same thing created on two devices converges
 *  - on conflict the newer `updatedAt` wins; ties go to the smaller id so
 *    every device picks the same winner
 *  - a deletion (tombstone) beats any version of the row that is not newer
 */
import { UNIQUE_KEYS } from '@/services/backup'
import type { DataTable } from '@/db/db'

export type Row = Record<string, unknown> & { id: string }
export type KeyFn = (row: Record<string, unknown>) => string
/** `${table}:${rowId}` → deletedAt (ISO) */
export type TombMap = Map<string, string>

/** Tables kept in sync. Settings / notification state / AI cache stay per device. */
export const SYNC_TABLES = [
  'tasks',
  'recurrences',
  'habits',
  'habitLogs',
  'goals',
  'milestones',
  'goalLogs',
  'healthLogs',
  'notes',
  'weeklyReviews',
  'expenseCategories',
  'expenses',
  'incomes',
  'recurringExpenses',
  'selfCareItems',
  'selfCareLogs',
  'workouts',
  'groceryItems',
  'meals',
  'pages',
] as const satisfies readonly DataTable[]
export type SyncTable = (typeof SYNC_TABLES)[number]

const month = (v: unknown) => String(v ?? '').slice(0, 7)

export const SYNC_KEYS: Partial<Record<SyncTable, KeyFn>> = {
  ...(UNIQUE_KEYS as Partial<Record<SyncTable, KeyFn>>),
  // recurring task instances generated independently on each device
  tasks: (r) => (r.seriesId && r.seriesDate ? `series:${r.seriesId}|${r.seriesDate}` : `id:${r.id}`),
  // fixed monthly expenses generated independently on each device
  expenses: (r) => (r.slipRef ? `slip:${r.slipRef}` : r.recurringId ? `rec:${r.recurringId}|${month(r.paidAt)}` : `id:${r.id}`),
  // default categories were seeded with random ids on older versions
  expenseCategories: (r) => `name:${String(r.name ?? '').trim().toLowerCase()}`,
}

export const tombKey = (table: string, id: string) => `${table}:${id}`
const ver = (r: Record<string, unknown> | undefined) => String(r?.updatedAt ?? r?.createdAt ?? '')

/** true when `a` should win over `b` */
export function newer(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const va = ver(a)
  const vb = ver(b)
  if (va !== vb) return va > vb
  return String(a.id) < String(b.id)
}

export interface TablePlan {
  put: Row[]
  /** local ids to delete */
  remove: string[]
  /** ids that lost a natural-key conflict: loser → winner (for re-pointing references) */
  replaced: Map<string, string>
  /** new tombstones to record (losers of key conflicts) */
  tombs: string[]
}

/**
 * Decide what to write locally so that `local` absorbs `remote`.
 * `tombs` holds the union of local + remote tombstones.
 */
export function planTable(table: SyncTable, local: Row[], remote: Row[], tombs: TombMap): TablePlan {
  const keyFn = SYNC_KEYS[table]
  const plan: TablePlan = { put: [], remove: [], replaced: new Map(), tombs: [] }
  // working view of the local table after the decisions taken so far
  const byId = new Map(local.map((r) => [r.id, r]))
  const byKey = new Map<string, Row>()
  if (keyFn) for (const r of local) byKey.set(keyFn(r), r)

  const drop = (r: Row, winner?: string) => {
    byId.delete(r.id)
    if (keyFn && byKey.get(keyFn(r))?.id === r.id) byKey.delete(keyFn(r))
    plan.remove.push(r.id)
    if (winner) {
      plan.replaced.set(r.id, winner)
      plan.tombs.push(r.id)
    }
  }

  // 1. deletions
  for (const r of local) {
    const t = tombs.get(tombKey(table, r.id))
    if (t !== undefined && ver(r) <= t) drop(r)
  }

  // 2. incoming rows
  for (const row of remote) {
    const t = tombs.get(tombKey(table, row.id))
    if (t !== undefined && ver(row) <= t) continue
    const sameId = byId.get(row.id)
    if (sameId && !newer(row, sameId)) continue
    const sameKey = keyFn ? byKey.get(keyFn(row)) : undefined
    if (sameKey && sameKey.id !== row.id) {
      if (!newer(row, sameKey)) {
        // the local twin wins → make sure the remote copy goes away everywhere
        plan.tombs.push(row.id)
        if (sameId) drop(sameId, sameKey.id)
        continue
      }
      drop(sameKey, row.id)
    }
    if (keyFn && sameId) {
      const oldKey = keyFn(sameId)
      if (byKey.get(oldKey)?.id === row.id) byKey.delete(oldKey)
    }
    byId.set(row.id, row)
    if (keyFn) byKey.set(keyFn(row), row)
    plan.put.push(row)
  }

  // byId is the final state: only put what survived, only remove what is gone
  plan.put = plan.put.filter((r) => byId.get(r.id) === r)
  plan.remove = [...new Set(plan.remove)].filter((id) => !byId.has(id))
  return plan
}

/** Union of tombstone lists (latest deletion wins), dropping entries older than `cutoff`. */
export function mergeTombs(lists: Iterable<[string, string]>[], cutoff: string): TombMap {
  const out: TombMap = new Map()
  for (const list of lists)
    for (const [k, v] of list) {
      if (v < cutoff) continue
      const cur = out.get(k)
      if (cur === undefined || v > cur) out.set(k, v)
    }
  return out
}
