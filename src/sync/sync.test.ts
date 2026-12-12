import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import { createWorkout, deleteWorkout, setMeal } from '@/services/life'
import { applyRemote, buildSyncFile, trackChanges, untracked, type SyncFile } from './sync'
import { SYNC_TABLES } from './merge'

/** let Dexie `complete` callbacks (tombstones) run */
const settle = () => new Promise((r) => setTimeout(r, 20))

const wipe = () => untracked(() => Promise.all([...SYNC_TABLES, 'tombstones'].map((t) => db.table(t).clear())))

beforeEach(async () => {
  trackChanges()
  await settle()
  await wipe()
})

/** Simulate "the other device": snapshot now, then wipe local state. */
async function otherDevice(): Promise<SyncFile> {
  const f = await buildSyncFile()
  await wipe()
  return f
}

describe('drive sync (local merge)', () => {
  it('pulls rows created on another device', async () => {
    await createWorkout({ date: '2026-12-10', type: 'วิ่ง', minutes: 30 })
    const remote = await otherDevice()
    await createWorkout({ date: '2026-12-11', type: 'ยิม', minutes: 45 })
    await applyRemote(remote)
    expect((await db.workouts.orderBy('date').toArray()).map((w) => w.type)).toEqual(['วิ่ง', 'ยิม'])
  })

  it('records deletions and applies remote deletions', async () => {
    const w = await createWorkout({ date: '2026-12-10', type: 'วิ่ง', minutes: 30 })
    const before = await buildSyncFile() // "phone" still has the workout
    await deleteWorkout(w.id)
    await settle()
    expect(await db.tombstones.count()).toBe(1)
    // phone's copy arrives: must not resurrect it
    await applyRemote(before)
    expect(await db.workouts.count()).toBe(0)
    // and our tombstone travels in the file
    const mine = await buildSyncFile()
    expect(mine.tombstones.map(([k]) => k)).toEqual([`workouts:${w.id}`])
  })

  it('converges meals created on both devices for the same slot', async () => {
    await setMeal('2026-12-10', 'lunch', 'ข้าวผัด')
    const remote = await otherDevice()
    await new Promise((r) => setTimeout(r, 5))
    await setMeal('2026-12-10', 'lunch', 'สลัด') // newer, different id
    await applyRemote(remote)
    const meals = await db.meals.toArray()
    expect(meals.map((m) => m.text)).toEqual(['สลัด'])
    // the losing remote id is tombstoned so the other device drops it too
    const f = await buildSyncFile()
    expect(f.tombstones.length).toBe(1)
  })

  it('does not treat a clear + reload (import / restore) as deletions', async () => {
    const w = await createWorkout({ date: '2026-12-10', type: 'วิ่ง', minutes: 30 })
    const rows = await db.workouts.toArray()
    await db.transaction('rw', db.workouts, async () => {
      await db.workouts.clear()
      await db.workouts.bulkPut(rows)
    })
    await settle()
    expect(await db.tombstones.count()).toBe(0)
    expect(await db.workouts.get(w.id)).toBeTruthy()
  })

  it('ignores invalid rows from the remote file', async () => {
    const remote: SyncFile = {
      app: 'personal-life-os-sync',
      format: 1,
      savedAt: '',
      device: 'x',
      data: { workouts: [{ id: 'bad', date: 'nope' } as never] },
      tombstones: [],
    }
    await applyRemote(remote)
    expect(await db.workouts.count()).toBe(0)
  })
})
