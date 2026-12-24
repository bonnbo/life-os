import { beforeEach, describe, expect, it } from 'vitest'
import { db, DATA_TABLES } from '@/db/db'
import { HabitSchema, SettingsSchema, TaskSchema } from '@/domain/schemas'
import { addDays, setTimeZone, today } from '@/lib/date'
import { describeRecurrence, nextOccurrence, occurrencesBetween, occursOn } from '@/lib/recurrence'
import { dueReminders, deliverReminders } from '@/features/notifications/deviceReminders'
import { createRecurrence, deleteRecurrence, HORIZON_DAYS, materialize, setRecurrenceActive, updateRecurrence } from './recurrences'
import { deleteTask, toggleTaskDone } from './tasks'
import { exportBundle, importBundle, parseBundle } from './backup'
import { loadSettings } from './settings'

const rule = (p: object) => ({ freq: 'daily' as const, interval: 1, weekDays: [] as number[], startDate: '2026-12-01', endDate: null, exceptions: [] as string[], ...p })

describe('recurrence math', () => {
  it('daily with interval', () => {
    expect(occurrencesBetween(rule({ interval: 3 }), '2026-12-01', '2026-12-10')).toEqual(['2026-12-01', '2026-12-04', '2026-12-07', '2026-12-10'])
  })

  it('weekdays skip weekends', () => {
    // 2026-12-05 Sat, 06 Sun
    expect(occurrencesBetween(rule({ freq: 'weekdays' }), '2026-12-04', '2026-12-08')).toEqual(['2026-12-04', '2026-12-07', '2026-12-08'])
  })

  it('weekly on chosen days, every 2 weeks', () => {
    const r = rule({ freq: 'weekly', weekDays: [1, 4], interval: 2 }) // Mon & Thu
    // week of 2026-11-30 (start week) → Thu 12-03; skip week of 12-07; week of 12-14 → Mon 14, Thu 17
    expect(occurrencesBetween(r, '2026-12-01', '2026-12-20')).toEqual(['2026-12-03', '2026-12-14', '2026-12-17'])
  })

  it('monthly clamps to the end of short months', () => {
    const r = rule({ freq: 'monthly', startDate: '2026-01-31' })
    expect(occurrencesBetween(r, '2026-01-01', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
  })

  it('respects end date and exceptions', () => {
    const r = rule({ endDate: '2026-12-04', exceptions: ['2026-12-02'] })
    expect(occurrencesBetween(r, '2026-11-01', '2026-12-31')).toEqual(['2026-12-01', '2026-12-03', '2026-12-04'])
    expect(occursOn(r, '2026-11-30')).toBe(false)
    expect(nextOccurrence(r, '2026-12-05')).toBeNull()
  })

  it('describes rules in Thai', () => {
    expect(describeRecurrence(rule({ freq: 'weekdays' }))).toBe('ทุกวันจันทร์–ศุกร์')
    expect(describeRecurrence(rule({ freq: 'monthly', interval: 2, startDate: '2026-12-15' }))).toBe('ทุก 2 เดือน วันที่ 15')
  })
})

describe('recurring task service', () => {
  beforeEach(async () => {
    setTimeZone('UTC')
    await Promise.all([...DATA_TABLES, 'snapshots', 'reminderLog'].map((t) => db.table(t).clear()))
    await loadSettings()
  })

  const t0 = () => today()
  const seriesTasks = (id: string) => db.tasks.where('seriesId').equals(id).sortBy('seriesDate')

  it('materialises the horizon once and is idempotent', async () => {
    const r = await createRecurrence({ title: 'สรุปยอด', startDate: t0(), freq: 'daily', startTime: '08:30' })
    expect(await seriesTasks(r.id)).toHaveLength(HORIZON_DAYS + 1)
    await materialize(r.id)
    await materialize(r.id)
    const list = await seriesTasks(r.id)
    expect(list).toHaveLength(HORIZON_DAYS + 1)
    expect(list[0]).toMatchObject({ date: t0(), startTime: '08:30', status: 'pending' })
  })

  it('does not recreate a deleted occurrence', async () => {
    const r = await createRecurrence({ title: 'x', startDate: t0(), freq: 'daily' })
    const [first] = await seriesTasks(r.id)
    await deleteTask(first.id)
    // force a regeneration pass over the same range
    await db.recurrences.update(r.id, { generatedThrough: addDays(t0(), -1) })
    await materialize(r.id)
    const dates = (await seriesTasks(r.id)).map((t) => t.seriesDate)
    expect(dates).not.toContain(t0())
    expect((await db.recurrences.get(r.id))!.exceptions).toEqual([t0()])
  })

  it('editing regenerates future pending tasks but keeps completed history', async () => {
    const r = await createRecurrence({ title: 'เดิม', startDate: t0(), freq: 'daily' })
    const [first] = await seriesTasks(r.id)
    await toggleTaskDone(first)
    await updateRecurrence(r.id, { title: 'ใหม่', freq: 'weekly', weekDays: [1] })
    const list = await seriesTasks(r.id)
    const done = list.filter((t) => t.status === 'completed')
    expect(done).toHaveLength(1)
    expect(done[0].title).toBe('เดิม')
    const pending = list.filter((t) => t.status === 'pending')
    expect(pending.length).toBeGreaterThan(0)
    expect(pending.every((t) => t.title === 'ใหม่')).toBe(true)
  })

  it('pause keeps today, resume refills; delete keeps history as plain tasks', async () => {
    const r = await createRecurrence({ title: 'x', startDate: t0(), freq: 'daily' })
    await setRecurrenceActive(r.id, false)
    expect((await seriesTasks(r.id)).map((t) => t.seriesDate)).toEqual([t0()])
    await setRecurrenceActive(r.id, true)
    expect(await seriesTasks(r.id)).toHaveLength(HORIZON_DAYS + 1)
    const [first] = await seriesTasks(r.id)
    await toggleTaskDone(first)
    await deleteRecurrence(r.id)
    expect(await db.recurrences.count()).toBe(0)
    const remaining = await db.tasks.toArray()
    expect(remaining).toHaveLength(1)
    expect(remaining[0].seriesId).toBeNull()
  })

  it('survives export → import (replace) without duplicates', async () => {
    const r = await createRecurrence({ title: 'x', startDate: t0(), freq: 'weekdays' })
    const n = (await seriesTasks(r.id)).length
    const json = JSON.stringify(await exportBundle())
    await importBundle(parseBundle(json), 'replace')
    expect(await seriesTasks(r.id)).toHaveLength(n)
  })

  it('rejects invalid rules', async () => {
    await expect(createRecurrence({ title: 'x', startDate: t0(), freq: 'weekly', weekDays: [] })).rejects.toThrow()
    await expect(createRecurrence({ title: 'x', startDate: t0(), endDate: addDays(t0(), -1) })).rejects.toThrow()
  })
})

describe('device reminders', () => {
  const meta = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
  const prefs = SettingsSchema.parse({ id: 'app' }).deviceNotifications
  const task = TaskSchema.parse({ id: 't1', title: 'ประชุม', date: '2026-12-01', startTime: '10:00', endTime: '11:00', ...meta })
  const habit = HabitSchema.parse({ id: 'h1', name: 'อ่าน', startDate: '2026-11-01', ...meta })
  const base = { tasks: [task], habits: [habit], habitLogs: [], healthLogs: [], prefs, today: '2026-12-01' }

  it('fires task reminders inside the lead window only', () => {
    expect(dueReminders({ ...base, nowTime: '09:49' }).some((r) => r.id.startsWith('task:'))).toBe(false)
    const r = dueReminders({ ...base, nowTime: '09:52' }).find((x) => x.id.startsWith('task:'))
    expect(r?.title).toBe('อีก 8 นาที: ประชุม')
    expect(dueReminders({ ...base, nowTime: '10:06' }).some((x) => x.id.startsWith('task:'))).toBe(false)
  })

  it('briefing, habit and health reminders respect time and state', () => {
    const morning = dueReminders({ ...base, nowTime: '08:05' })
    expect(morning.find((r) => r.id === 'brief:2026-12-01')?.body).toContain('วันนี้มี 1 งาน')
    const evening = dueReminders({ ...base, nowTime: '21:10' }).map((r) => r.id)
    expect(evening).toEqual(expect.arrayContaining(['habits:2026-12-01', 'health:2026-12-01']))
    const doneAll = dueReminders({
      ...base,
      habitLogs: [{ id: 'l', habitId: 'h1', date: '2026-12-01', count: 1, ...meta }],
      healthLogs: [{ id: 'x', date: '2026-12-01', energy: 7, ...meta } as never],
      nowTime: '21:10',
    })
    expect(doneAll).toHaveLength(0)
    expect(dueReminders({ ...base, prefs: { ...prefs, habitReminder: null }, nowTime: '20:30' }).some((r) => r.id.startsWith('habits'))).toBe(false)
  })

  it('delivers each reminder id only once', async () => {
    await db.reminderLog.clear()
    const shown: string[] = []
    ;(globalThis as { Notification?: unknown }).Notification = class {
      constructor(title: string) {
        shown.push(title)
      }
    }
    const list = [{ id: 'a', title: 'A', body: '', url: './' }]
    expect(await deliverReminders(list)).toBe(1)
    expect(await deliverReminders(list)).toBe(0)
    expect(shown).toEqual(['A'])
  })
})

describe('database migration v1 → v2', () => {
  it('keeps existing data and back-fills new task fields', async () => {
    const { default: Dexie } = await import('dexie')
    const { LifeDB } = await import('@/db/db')
    const name = 'migration-test'
    const v1 = new Dexie(name)
    v1.version(1).stores({ tasks: 'id, date, status, priority, category, goalId, completedAt, updatedAt', settings: 'id' })
    await v1.open()
    await v1.table('tasks').add({ id: 'old', title: 'งานเก่า', date: '2026-11-30', status: 'pending', priority: 'high', category: '', goalId: null, completedAt: null, notes: '', startTime: null, endTime: null, createdAt: '2026-11-30T00:00:00Z', updatedAt: '2026-11-30T00:00:00Z' })
    v1.close()

    const v2 = new LifeDB(name)
    const t = await v2.tasks.get('old')
    expect(t?.title).toBe('งานเก่า')
    expect(t?.seriesId).toBeNull()
    expect(t?.seriesDate).toBeNull()
    expect(TaskSchema.safeParse(t).success).toBe(true)
    expect(await v2.recurrences.count()).toBe(0)
    v2.close()
  })
})
