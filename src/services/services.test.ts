import { beforeEach, describe, expect, it } from 'vitest'
import { db, DATA_TABLES } from '@/db/db'
import { setTimeZone } from '@/lib/date'
import { ValidationError } from './core'
import { createTask, deleteTask, toggleTaskDone, updateTask } from './tasks'
import { checkInHabit, createHabit, deleteHabit, getHabitCount, setHabitCount } from './habits'
import { addMilestone, createGoal, deleteGoal, deleteGoalLog, logGoalProgress, toggleMilestone } from './goals'
import { upsertHealthLog } from './health'
import { createNote, normalizeTags } from './notes'
import { exportBundle, importBundle, parseBundle, resetAllData, restoreSnapshot } from './backup'
import { loadSettings, updateSettings } from './settings'

beforeEach(async () => {
  setTimeZone('UTC')
  await Promise.all([...DATA_TABLES, 'snapshots'].map((t) => db.table(t).clear()))
  await loadSettings()
})

describe('tasks', () => {
  it('creates with defaults, validates, and manages completion timestamps', async () => {
    const t = await createTask({ title: '  เขียนรายงาน  ', date: '2026-12-01' })
    expect(t.title).toBe('เขียนรายงาน')
    expect(t.priority).toBe('medium')
    expect(t.status).toBe('pending')
    const done = await toggleTaskDone(t)
    expect(done.status).toBe('completed')
    expect(done.completedAt).toBeTruthy()
    const undone = await toggleTaskDone(done)
    expect(undone.completedAt).toBeNull()
    await deleteTask(t.id)
    expect(await db.tasks.count()).toBe(0)
  })

  it('rejects invalid input with field errors', async () => {
    await expect(createTask({ title: '' })).rejects.toBeInstanceOf(ValidationError)
    try {
      await createTask({ title: 'x', date: '2026-12-01', startTime: '10:00', endTime: '09:00' })
    } catch (e) {
      expect((e as ValidationError).fields.endTime).toBeTruthy()
    }
    await expect(createTask({ title: 'x', startTime: '10:00' })).rejects.toBeInstanceOf(ValidationError)
    await expect(updateTask('missing', { title: 'y' })).rejects.toThrow()
  })
})

describe('habits', () => {
  it('upserts one log per habit per day and toggles/increments', async () => {
    const h = await createHabit({ name: 'น้ำ', target: 3 })
    await checkInHabit(h, '2026-12-01')
    await checkInHabit(h, '2026-12-01')
    expect(await getHabitCount(h.id, '2026-12-01')).toBe(2)
    await setHabitCount(h.id, '2026-12-01', 3)
    await checkInHabit(h, '2026-12-01') // wraps to 0 after target
    expect(await getHabitCount(h.id, '2026-12-01')).toBe(0)
    expect(await db.habitLogs.count()).toBe(0)
    const simple = await createHabit({ name: 'อ่าน' })
    await checkInHabit(simple, '2026-12-01')
    expect(await getHabitCount(simple.id, '2026-12-01')).toBe(1)
    await deleteHabit(simple.id)
    expect(await db.habitLogs.where('habitId').equals(simple.id).count()).toBe(0)
  })

  it('validates schedule days', async () => {
    await expect(createHabit({ name: 'x', days: [] })).rejects.toBeInstanceOf(ValidationError)
  })
})

describe('goals', () => {
  it('creates goals with milestones, tracks numeric progress and cascades delete', async () => {
    const g = await createGoal({ title: 'อ่านหนังสือ', startDate: '2026-11-01' }, ['บทที่ 1', '', 'บทที่ 2'])
    const ms = await db.milestones.where('goalId').equals(g.id).toArray()
    expect(ms).toHaveLength(2)
    const m = await toggleMilestone(ms[0])
    expect(m.done).toBe(true)
    expect(m.doneAt).toBeTruthy()
    await addMilestone(g.id, 'บทที่ 3')

    const n = await createGoal({ title: 'เก็บเงิน', startDate: '2026-11-01', progressMode: 'numeric', startValue: 0, targetValue: 1000 })
    await logGoalProgress(n.id, { date: '2026-11-10', value: 300 })
    const later = await logGoalProgress(n.id, { date: '2026-11-20', value: 500 })
    await logGoalProgress(n.id, { date: '2026-11-15', value: 400 }) // back-dated: should not override latest
    expect((await db.goals.get(n.id))!.currentValue).toBe(500)
    await deleteGoalLog(later.id)
    expect((await db.goals.get(n.id))!.currentValue).toBe(400)

    const t = await createTask({ title: 'linked', goalId: g.id })
    await deleteGoal(g.id)
    expect(await db.milestones.where('goalId').equals(g.id).count()).toBe(0)
    expect((await db.tasks.get(t.id))!.goalId).toBeNull()
  })

  it('validates deadline and numeric targets', async () => {
    await expect(createGoal({ title: 'x', startDate: '2026-12-01', deadline: '2026-11-01' })).rejects.toBeInstanceOf(ValidationError)
    await expect(createGoal({ title: 'x', progressMode: 'numeric', targetValue: null })).rejects.toBeInstanceOf(ValidationError)
  })
})

describe('health + notes', () => {
  it('keeps a single health log per date', async () => {
    await upsertHealthLog('2026-12-01', { sleepHours: 7, energy: 6 })
    const updated = await upsertHealthLog('2026-12-01', { energy: 8 })
    expect(await db.healthLogs.count()).toBe(1)
    expect(updated.sleepHours).toBe(7)
    expect(updated.energy).toBe(8)
    await expect(upsertHealthLog('2026-12-02', { energy: 11 })).rejects.toBeInstanceOf(ValidationError)
    await expect(upsertHealthLog('2026-12-02', { sleepHours: 25 })).rejects.toBeInstanceOf(ValidationError)
  })

  it('normalises tags and requires some content', async () => {
    expect(normalizeTags('#Excel, excel, งาน , ,')).toEqual(['Excel', 'งาน'])
    await expect(createNote({ title: '', content: '   ' })).rejects.toBeInstanceOf(ValidationError)
    const n = await createNote({ content: 'idea', tags: ['a', 'A'] })
    expect(n.tags).toEqual(['a'])
  })
})

describe('settings', () => {
  it('rejects invalid time zones', async () => {
    await expect(updateSettings({ timeZone: 'Mars/Olympus' })).rejects.toBeInstanceOf(ValidationError)
    const s = await updateSettings({ timeZone: 'Asia/Bangkok' })
    expect(s.timeZone).toBe('Asia/Bangkok')
  })
})

describe('backup / import', () => {
  it('round-trips a full export (replace mode)', async () => {
    const t = await createTask({ title: 'งาน A', date: '2026-12-01' })
    const h = await createHabit({ name: 'นิสัย' })
    await setHabitCount(h.id, '2026-12-01', 1)
    await upsertHealthLog('2026-12-01', { energy: 7 })
    const json = JSON.stringify(await exportBundle())

    await resetAllData()
    expect(await db.tasks.count()).toBe(0)
    const parsed = parseBundle(json)
    expect(parsed.report.ok).toBe(true)
    await importBundle(parsed, 'replace')
    expect((await db.tasks.get(t.id))!.title).toBe('งาน A')
    expect(await db.habitLogs.count()).toBe(1)
    expect(await db.healthLogs.count()).toBe(1)
  })

  it('merge keeps the newer version and resolves unique-key conflicts', async () => {
    const t = await createTask({ title: 'เก่า' })
    await upsertHealthLog('2026-12-01', { energy: 3 })
    const bundle = await exportBundle()
    // local edit after export → local is newer
    await new Promise((r) => setTimeout(r, 5))
    await updateTask(t.id, { title: 'ใหม่กว่า' })
    // incoming health log for same date but different id, newer timestamp
    const future = new Date(Date.now() + 60_000).toISOString()
    ;(bundle.data.healthLogs as Record<string, unknown>[])[0] = { ...(bundle.data.healthLogs[0] as object), id: 'other-id', energy: 9, updatedAt: future }
    await importBundle(parseBundle(JSON.stringify(bundle)), 'merge')
    expect((await db.tasks.get(t.id))!.title).toBe('ใหม่กว่า')
    const logs = await db.healthLogs.toArray()
    expect(logs).toHaveLength(1)
    expect(logs[0].energy).toBe(9)
  })

  it('rejects foreign or corrupted files without writing', async () => {
    expect(parseBundle('not json').report.ok).toBe(false)
    expect(parseBundle(JSON.stringify({ hello: 1 })).report.ok).toBe(false)
    const bad = parseBundle(JSON.stringify({ app: 'personal-life-os', schemaVersion: 1, data: { tasks: [{ id: 'x', title: '' }] } }))
    expect(bad.report.ok).toBe(false)
    await expect(importBundle(bad, 'replace')).rejects.toThrow()
  })

  it('takes a snapshot before reset and can restore it', async () => {
    await createTask({ title: 'สำคัญ' })
    await resetAllData()
    const snap = await db.snapshots.orderBy('createdAt').last()
    expect(snap?.reason).toBe('before-reset')
    await restoreSnapshot(snap!.id)
    expect(await db.tasks.count()).toBe(1)
  })
})
