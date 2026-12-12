/**
 * Backup / export / import.
 *
 *  - exportBundle()   → full JSON backup of every data table
 *  - importBundle()   → validated restore ("replace" or "merge")
 *  - local snapshots  → automatic daily copy kept inside IndexedDB, plus a
 *                       safety snapshot before every import / reset
 */
import { z } from 'zod'
import { db, DATA_TABLES, type DataTable, type Snapshot } from '@/db/db'
import {
  AIInsightSchema,
  GoalLogSchema,
  GoalSchema,
  HabitLogSchema,
  HabitSchema,
  HealthLogSchema,
  MilestoneSchema,
  NoteSchema,
  RecurrenceSchema,
  NotificationStateSchema,
  SettingsSchema,
  TaskSchema,
  WeeklyReviewSchema,
} from '@/domain/schemas'
import { getTimeZone, nowISO, today } from '@/lib/date'
import { uid } from '@/lib/utils'
import { materializeAll } from './recurrences'
import { generateRecurringExpenses } from './money'
import { GroceryItemSchema, MealSchema, PageSchema, SelfCareItemSchema, SelfCareLogSchema, WorkoutSchema } from '@/domain/life'
import { ExpenseCategorySchema, ExpenseSchema, IncomeSchema, RecurringExpenseSchema } from '@/domain/money'

export const BUNDLE_APP = 'personal-life-os'
export const BUNDLE_VERSION = 1

export const TABLE_SCHEMAS: Record<DataTable, z.ZodType> = {
  tasks: TaskSchema,
  recurrences: RecurrenceSchema,
  habits: HabitSchema,
  habitLogs: HabitLogSchema,
  goals: GoalSchema,
  milestones: MilestoneSchema,
  goalLogs: GoalLogSchema,
  healthLogs: HealthLogSchema,
  notes: NoteSchema,
  weeklyReviews: WeeklyReviewSchema,
  aiInsights: AIInsightSchema,
  notificationState: NotificationStateSchema,
  settings: SettingsSchema,
  expenseCategories: ExpenseCategorySchema,
  expenses: ExpenseSchema,
  incomes: IncomeSchema,
  recurringExpenses: RecurringExpenseSchema,
  selfCareItems: SelfCareItemSchema,
  selfCareLogs: SelfCareLogSchema,
  workouts: WorkoutSchema,
  groceryItems: GroceryItemSchema,
  meals: MealSchema,
  pages: PageSchema,
}

/** Natural unique keys (besides id) that must not collide on merge. */
export const UNIQUE_KEYS: Partial<Record<DataTable, (row: Record<string, unknown>) => string>> = {
  habitLogs: (r) => `${r.habitId}|${r.date}`,
  healthLogs: (r) => String(r.date),
  weeklyReviews: (r) => String(r.weekStart),
  incomes: (r) => String(r.month),
  selfCareLogs: (r) => `${r.itemId}|${r.date}`,
  meals: (r) => `${r.date}|${r.slot}`,
  expenses: (r) => (r.slipRef ? `slip:${r.slipRef}` : `id:${r.id}`),
}

export interface ExportBundle {
  app: typeof BUNDLE_APP
  schemaVersion: number
  exportedAt: string
  timeZone: string
  data: Record<DataTable, unknown[]>
}

export async function exportBundle(): Promise<ExportBundle> {
  const data = {} as Record<DataTable, unknown[]>
  await db.transaction('r', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const t of DATA_TABLES) data[t] = await db.table(t).toArray()
  })
  return { app: BUNDLE_APP, schemaVersion: BUNDLE_VERSION, exportedAt: nowISO(), timeZone: getTimeZone(), data }
}

export async function markBackedUp() {
  const s = await db.settings.get('app')
  if (s) await db.settings.put({ ...s, lastBackupAt: nowISO() })
}

export interface ImportReport {
  ok: boolean
  counts: Partial<Record<DataTable, number>>
  errors: string[]
}

export interface ParsedBundle {
  bundle: { data: Record<DataTable, Record<string, unknown>[]> }
  report: ImportReport
}

/** Parse + validate a backup file. Never writes. */
export function parseBundle(text: string): ParsedBundle {
  const errors: string[] = []
  const counts: Partial<Record<DataTable, number>> = {}
  const data = {} as Record<DataTable, Record<string, unknown>[]>
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { bundle: { data }, report: { ok: false, counts, errors: ['ไฟล์ไม่ใช่ JSON ที่ถูกต้อง'] } }
  }
  const head = z
    .object({ app: z.literal(BUNDLE_APP), schemaVersion: z.number().int(), data: z.record(z.string(), z.unknown()) })
    .safeParse(raw)
  if (!head.success) {
    return {
      bundle: { data },
      report: { ok: false, counts, errors: ['ไฟล์นี้ไม่ใช่ไฟล์สำรองของ Personal Life OS'] },
    }
  }
  if (head.data.schemaVersion > BUNDLE_VERSION) {
    errors.push(`ไฟล์มาจากเวอร์ชันที่ใหม่กว่า (v${head.data.schemaVersion}) กรุณาอัปเดตแอปก่อน`)
  }
  for (const t of DATA_TABLES) {
    const rows = head.data.data[t]
    if (rows === undefined) {
      data[t] = []
      continue
    }
    if (!Array.isArray(rows)) {
      errors.push(`ตาราง ${t}: รูปแบบไม่ถูกต้อง`)
      continue
    }
    const valid: Record<string, unknown>[] = []
    rows.forEach((row, i) => {
      const r = TABLE_SCHEMAS[t].safeParse(row)
      if (r.success) valid.push(r.data as Record<string, unknown>)
      else if (errors.length < 20) errors.push(`ตาราง ${t} แถว ${i + 1}: ${r.error.issues[0]?.message ?? 'ไม่ถูกต้อง'}`)
    })
    data[t] = valid
    counts[t] = valid.length
  }
  return { bundle: { data }, report: { ok: errors.length === 0, counts, errors } }
}

/**
 * Write a validated bundle.
 *  - replace: wipe all data tables then load the file
 *  - merge:   upsert by id; on conflicts the newer `updatedAt` wins
 * A safety snapshot is always taken first.
 */
export async function importBundle(parsed: ParsedBundle, mode: 'replace' | 'merge') {
  if (!parsed.report.ok) throw new Error('ไฟล์มีข้อผิดพลาด ไม่สามารถนำเข้าได้')
  await createSnapshot('before-import')
  const { data } = parsed.bundle
  await db.transaction('rw', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const t of DATA_TABLES) {
      const table = db.table(t)
      const incoming = data[t] ?? []
      if (mode === 'replace') {
        await table.clear()
        await table.bulkPut(incoming)
        continue
      }
      const existing = (await table.toArray()) as Record<string, unknown>[]
      const byId = new Map(existing.map((r) => [r.id as string, r]))
      const keyFn = UNIQUE_KEYS[t]
      const byKey = keyFn ? new Map(existing.map((r) => [keyFn(r), r])) : null
      const toPut: Record<string, unknown>[] = []
      const toDelete: string[] = []
      for (const row of incoming) {
        const sameId = byId.get(row.id as string)
        const sameKey = byKey?.get(keyFn!(row))
        const rival = sameId ?? sameKey
        if (rival && String(rival.updatedAt ?? '') > String(row.updatedAt ?? '')) continue
        if (sameKey && sameKey.id !== row.id) toDelete.push(sameKey.id as string)
        toPut.push(row)
      }
      if (toDelete.length) await table.bulkDelete(toDelete)
      if (toPut.length) await table.bulkPut(toPut)
    }
  })
  await materializeAll().catch((e) => console.warn('recurrence generation after import failed', e))
  await generateRecurringExpenses().catch((e) => console.warn('fixed expense generation after import failed', e))
}

/* ---------------- CSV export ---------------- */
function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  const s = Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return ''
  const cols = Array.from(rows.reduce((set, r) => (Object.keys(r).forEach((k) => set.add(k)), set), new Set<string>()))
  const lines = [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))]
  // BOM so Excel opens Thai text correctly
  return '﻿' + lines.join('\r\n')
}

/* ---------------- Snapshots ---------------- */
const MAX_AUTO = 7
const MAX_OTHER = 5

export async function createSnapshot(reason: Snapshot['reason']) {
  const bundle = await exportBundle()
  const json = JSON.stringify(bundle)
  const snap: Snapshot = { id: uid(), createdAt: nowISO(), date: today(), reason, sizeBytes: json.length, data: json }
  await db.snapshots.add(snap)
  await pruneSnapshots()
  return snap
}

async function pruneSnapshots() {
  const all = await db.snapshots.orderBy('createdAt').reverse().toArray()
  const auto = all.filter((s) => s.reason === 'auto')
  const other = all.filter((s) => s.reason !== 'auto')
  const drop = [...auto.slice(MAX_AUTO), ...other.slice(MAX_OTHER)].map((s) => s.id)
  if (drop.length) await db.snapshots.bulkDelete(drop)
}

async function hasAnyData() {
  for (const t of DATA_TABLES) {
    if (t === 'settings' || t === 'notificationState') continue
    if ((await db.table(t).count()) > 0) return true
  }
  return false
}

/** Called on startup: take at most one automatic snapshot per day. */
export async function autoSnapshotIfDue() {
  const s = await db.settings.get('app')
  const d = today()
  if (!s || s.lastAutoSnapshotDate === d) return false
  if (!(await hasAnyData())) return false
  await createSnapshot('auto')
  await db.settings.put({ ...s, lastAutoSnapshotDate: d })
  return true
}

export async function restoreSnapshot(id: string) {
  const snap = await db.snapshots.get(id)
  if (!snap) throw new Error('ไม่พบ snapshot')
  const parsed = parseBundle(snap.data)
  await importBundle(parsed, 'replace')
}

export async function deleteSnapshot(id: string) {
  await db.snapshots.delete(id)
}

/** Delete all user data (settings are kept). A snapshot is taken first. */
export async function resetAllData() {
  await createSnapshot('before-reset')
  await db.transaction('rw', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const t of DATA_TABLES) if (t !== 'settings') await db.table(t).clear()
  })
}
