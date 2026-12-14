/**
 * Google Drive sync orchestrator.
 *
 *  - tracks local changes + deletions with Dexie hooks (tombstones)
 *  - syncNow(): download the Drive file → merge into IndexedDB → upload
 *  - auto-sync shortly after local edits, when the app regains focus and
 *    every few minutes, as long as the Google token is still valid
 */
import { useSyncExternalStore } from 'react'
import { db, type Tombstone } from '@/db/db'
import { TABLE_SCHEMAS } from '@/services/backup'
import { materializeAll } from '@/services/recurrences'
import { nowISO } from '@/lib/date'
import { errorMessage } from '@/lib/utils'
import { mergeTombs, planTable, SYNC_TABLES, tombKey, type Row, type SyncTable } from './merge'
import { AuthExpiredError, downloadFile, findSyncFile, preloadGoogle, SCOPE_FILE, signIn, signOut, storedToken, tokenHasScope, uploadFile } from './google'
import { createInboxSheet, processInbox, type InboxResult } from './inbox'

const LS_STATE = 'lifeos.sync.state'
const SYNC_FORMAT = 1
const TOMB_DAYS = 90
const DEBOUNCE_MS = 4000
const POLL_MS = 3 * 60_000

export interface SyncFile {
  app: 'personal-life-os-sync'
  format: number
  savedAt: string
  device: string
  data: Partial<Record<SyncTable, Row[]>>
  tombstones: [string, string][]
  /** the shared "Life OS Inbox" Google Sheet */
  inboxSheetId?: string | null
}

interface Persisted {
  enabled: boolean
  lastSyncAt: string | null
  remoteModified: string | null
  fileId: string | null
  deviceId: string
  inboxSheetId: string | null
  inboxLast: (InboxResult & { at: string }) | null
}

export interface SyncState extends Persisted {
  status: 'off' | 'idle' | 'syncing' | 'needs-auth' | 'error'
  error: string | null
  dirty: boolean
  inboxError: string | null
}

function loadPersisted(): Persisted {
  const base: Persisted = { enabled: false, lastSyncAt: null, remoteModified: null, fileId: null, deviceId: Math.random().toString(36).slice(2, 10), inboxSheetId: null, inboxLast: null }
  try {
    const raw = localStorage.getItem(LS_STATE)
    return raw ? { ...base, ...(JSON.parse(raw) as Partial<Persisted>) } : base
  } catch {
    return base
  }
}

const p0 = loadPersisted()
let state: SyncState = { ...p0, status: p0.enabled ? 'idle' : 'off', error: null, dirty: false, inboxError: null }
const listeners = new Set<() => void>()
function set(p: Partial<SyncState>) {
  state = { ...state, ...p }
  try {
    const { enabled, lastSyncAt, remoteModified, fileId, deviceId, inboxSheetId, inboxLast } = state
    localStorage.setItem(LS_STATE, JSON.stringify({ enabled, lastSyncAt, remoteModified, fileId, deviceId, inboxSheetId, inboxLast } satisfies Persisted))
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l())
}

export const getSyncState = () => state
export function useSync() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

/* ---------------- change tracking ---------------- */

/** true while the sync itself writes, so its writes don't count as edits */
let applying = false
let hooked = false
let timer: ReturnType<typeof setTimeout> | null = null

function markDirty() {
  if (applying) return
  if (!state.dirty) set({ dirty: true })
  if (!state.enabled) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void autoSync(), DEBOUNCE_MS)
}

function recordTombstone(table: SyncTable, rowId: string) {
  // a clear()+reload (import / restore) deletes and re-adds the same ids: not a deletion
  void db
    .table(table)
    .get(rowId)
    .then((still) => {
      if (still) return
      const t: Tombstone = { id: tombKey(table, rowId), table, rowId, deletedAt: nowISO() }
      return db.tombstones.put(t)
    })
    .catch((e) => console.warn('tombstone failed', e))
}

function forgetTombstone(table: SyncTable, rowId: string) {
  db.tombstones.delete(tombKey(table, rowId)).catch(() => {})
}

/** Run writes that must not count as local edits (used by tests / internal resets). */
export async function untracked<T>(fn: () => Promise<T>): Promise<T> {
  applying = true
  try {
    return await fn()
  } finally {
    applying = false
  }
}

/** Install Dexie hooks once (call at startup, also when sync is off – deletions must be remembered). */
export function trackChanges() {
  if (hooked) return
  hooked = true
  for (const t of SYNC_TABLES) {
    const table = db.table(t)
    table.hook('creating', function (pk, obj, tx) {
      if (applying) return
      const id = String(pk ?? (obj as { id?: string }).id)
      tx.on('complete', () => {
        forgetTombstone(t, id)
        markDirty()
      })
    })
    table.hook('updating', function (_mods, _pk, _obj, tx) {
      if (!applying) tx.on('complete', markDirty)
    })
    table.hook('deleting', function (pk, _obj, tx) {
      if (applying) return
      const id = String(pk)
      tx.on('complete', () => {
        recordTombstone(t, id)
        markDirty()
      })
    })
  }
}

/* ---------------- merge into IndexedDB ---------------- */

function validRows(table: SyncTable, rows: unknown): Row[] {
  if (!Array.isArray(rows)) return []
  const out: Row[] = []
  for (const r of rows) {
    const p = TABLE_SCHEMAS[table].safeParse(r)
    if (p.success) out.push(p.data as Row)
  }
  return out
}

export function parseSyncFile(text: string): SyncFile | null {
  try {
    const j = JSON.parse(text) as Partial<SyncFile>
    if (j.app !== 'personal-life-os-sync' || typeof j.format !== 'number') return null
    if (j.format > SYNC_FORMAT) throw new Error('ข้อมูลบน Drive มาจากแอปเวอร์ชันใหม่กว่า กรุณาอัปเดตแอปก่อน')
    return { app: j.app, format: j.format, savedAt: String(j.savedAt ?? ''), device: String(j.device ?? ''), data: j.data ?? {}, tombstones: Array.isArray(j.tombstones) ? j.tombstones : [], inboxSheetId: typeof j.inboxSheetId === 'string' ? j.inboxSheetId : null }
  } catch (e) {
    if (e instanceof Error && e.message.includes('เวอร์ชันใหม่กว่า')) throw e
    return null
  }
}

const cutoff = () => new Date(Date.now() - TOMB_DAYS * 86_400_000).toISOString()

/** Merge a remote snapshot into the local database. Returns number of local changes. */
export async function applyRemote(remote: SyncFile | null): Promise<number> {
  const localTombs = await db.tombstones.toArray()
  const tombs = mergeTombs([localTombs.map((t) => [t.id, t.deletedAt] as [string, string]), remote?.tombstones ?? []], cutoff())
  let changes = 0
  const newTombs: Tombstone[] = []
  const tables = SYNC_TABLES.map((t) => db.table(t))
  applying = true
  try {
    await db.transaction('rw', [...tables, db.tombstones], async () => {
      for (const t of SYNC_TABLES) {
        const table = db.table(t)
        const local = (await table.toArray()) as Row[]
        const plan = planTable(t, local, validRows(t, remote?.data[t]), tombs)
        if (plan.remove.length) await table.bulkDelete(plan.remove)
        if (plan.put.length) await table.bulkPut(plan.put)
        changes += plan.remove.length + plan.put.length
        const at = nowISO()
        for (const id of plan.tombs) {
          tombs.set(tombKey(t, id), at)
          newTombs.push({ id: tombKey(t, id), table: t, rowId: id, deletedAt: at })
        }
        // re-point references to merged duplicate categories
        if (t === 'expenseCategories' && plan.replaced.size) {
          for (const [from, to] of plan.replaced) {
            await db.expenses.where('categoryId').equals(from).modify({ categoryId: to, updatedAt: nowISO() })
            await db.recurringExpenses.filter((r) => r.categoryId === from).modify({ categoryId: to, updatedAt: nowISO() })
          }
        }
      }
      // persist the merged tombstone list (pruned)
      await db.tombstones.clear()
      await db.tombstones.bulkPut([...tombs].map(([id, deletedAt]) => ({ id, table: id.slice(0, id.indexOf(':')), rowId: id.slice(id.indexOf(':') + 1), deletedAt })))
    })
  } finally {
    applying = false
  }
  if (changes) await materializeAll().catch((e) => console.warn('recurrence generation after sync failed', e))
  return changes
}

export async function buildSyncFile(): Promise<SyncFile> {
  const data: Partial<Record<SyncTable, Row[]>> = {}
  const tables = SYNC_TABLES.map((t) => db.table(t))
  let tombstones: [string, string][] = []
  await db.transaction('r', [...tables, db.tombstones], async () => {
    for (const t of SYNC_TABLES) data[t] = (await db.table(t).toArray()) as Row[]
    tombstones = (await db.tombstones.toArray()).map((t) => [t.id, t.deletedAt])
  })
  return { app: 'personal-life-os-sync', format: SYNC_FORMAT, savedAt: nowISO(), device: state.deviceId, data, tombstones, inboxSheetId: state.inboxSheetId }
}

/* ---------------- sync ---------------- */

let running: Promise<void> | null = null

async function runSync(token: string, opts: { force?: boolean } = {}) {
  set({ status: 'syncing', error: null })
  const wasDirty = state.dirty
  const file = await findSyncFile(token)
  let remote: SyncFile | null = null
  const remoteChanged = !!file && (file.modifiedTime !== state.remoteModified || file.id !== state.fileId)
  if (file && (remoteChanged || opts.force)) {
    remote = parseSyncFile(await downloadFile(token, file.id))
    await applyRemote(remote)
  } else if (!file) {
    await applyRemote(null) // prune tombstones only
  }
  if (remote?.inboxSheetId && !state.inboxSheetId) set({ inboxSheetId: remote.inboxSheetId })
  const imported = await runInbox(token)
  // upload when we have something the remote may not (local edits, first sync, merged a stale remote)
  if (!file || wasDirty || remoteChanged || opts.force || imported > 0) {
    set({ dirty: false })
    const body = JSON.stringify(await buildSyncFile())
    const saved = await uploadFile(token, body, file?.id ?? null)
    set({ fileId: saved.id, remoteModified: saved.modifiedTime })
  }
  set({ status: 'idle', lastSyncAt: nowISO() })
}

/** Pull new rows from the Inbox sheet. Never fails the sync itself. */
async function runInbox(token: string): Promise<number> {
  if (!state.inboxSheetId) return 0
  if (!tokenHasScope(SCOPE_FILE)) {
    set({ inboxError: 'ต้องอนุญาตสิทธิ์ Google เพิ่ม: แตะ "ซิงค์ตอนนี้" หนึ่งครั้ง' })
    return 0
  }
  try {
    const r = await processInbox(token, state.inboxSheetId)
    set({ inboxError: null, inboxLast: r.imported || r.failed || !state.inboxLast ? { ...r, at: nowISO() } : state.inboxLast })
    return r.imported
  } catch (e) {
    if (e instanceof AuthExpiredError) throw e
    set({ inboxError: errorMessage(e) })
    return 0
  }
}

/** A token from a tap that also covers the Inbox sheet when one is linked. */
async function tapToken(needFile: boolean): Promise<string> {
  const t = storedToken()
  if (t && (!needFile || tokenHasScope(SCOPE_FILE))) return t
  return signIn(false)
}

/** Create the shared Inbox sheet (from a tap) and link it on every device via the sync file. */
export async function createInbox() {
  if (running) await running.catch(() => {})
  const token = await tapToken(true)
  const id = await createInboxSheet(token)
  set({ inboxSheetId: id, inboxError: null, inboxLast: null })
  await syncNow({ force: true })
  return id
}

function handleError(e: unknown) {
  if (e instanceof AuthExpiredError) set({ status: 'needs-auth', error: null })
  else set({ status: 'error', error: errorMessage(e) })
}

/** Background sync: only when a valid token exists (no popup). */
export async function autoSync() {
  if (!state.enabled || running || !navigator.onLine) return
  const token = storedToken()
  if (!token) {
    if (state.status !== 'needs-auth') set({ status: 'needs-auth' })
    return
  }
  running = runSync(token).catch(handleError)
  await running
  running = null
}

/** Sync from a tap: gets a fresh token (popup) when needed. */
export async function syncNow(opts: { force?: boolean } = {}) {
  if (running) return running
  running = (async () => {
    try {
      const token = await tapToken(!!state.inboxSheetId)
      await runSync(token, opts)
    } catch (e) {
      handleError(e)
      throw e
    }
  })().finally(() => {
    running = null
  })
  return running
}

/** First connection: consent screen, then a full two-way merge. */
export async function connect() {
  set({ status: 'syncing', error: null })
  try {
    const token = await signIn(true)
    set({ enabled: true, fileId: null, remoteModified: null, dirty: true })
    running = runSync(token, { force: true })
    await running
  } catch (e) {
    if (!state.enabled) set({ status: 'off', error: errorMessage(e) })
    else handleError(e)
    throw e
  } finally {
    running = null
  }
}

export async function disconnect() {
  await signOut()
  set({ enabled: false, status: 'off', error: null, fileId: null, remoteModified: null })
}

let started = false
/** Call once at startup. */
export function startSync() {
  trackChanges()
  if (started || typeof window === 'undefined') return
  started = true
  if (state.enabled) {
    preloadGoogle()
    void autoSync()
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void autoSync()
  })
  window.addEventListener('online', () => void autoSync())
  setInterval(() => {
    if (document.visibilityState === 'visible') void autoSync()
  }, POLL_MS)
}
