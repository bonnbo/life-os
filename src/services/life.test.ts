import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import { clearBoughtGroceries, createGrocery, createSelfCareItem, deleteSelfCareItem, setMeal, toggleSelfCare } from './life'
import { exportBundle, importBundle, parseBundle } from './backup'

beforeEach(async () => {
  await Promise.all(['selfCareItems', 'selfCareLogs', 'workouts', 'groceryItems', 'meals'].map((t) => db.table(t).clear()))
})

describe('life services', () => {
  it('toggles self-care check-ins and removes logs with the item', async () => {
    const i = await createSelfCareItem({ group: 'ผิว', name: 'กันแดด' })
    expect(await toggleSelfCare(i.id, '2026-12-05')).toBe(true)
    expect(await db.selfCareLogs.count()).toBe(1)
    expect(await toggleSelfCare(i.id, '2026-12-05')).toBe(false)
    await toggleSelfCare(i.id, '2026-12-06')
    await deleteSelfCareItem(i.id)
    expect(await db.selfCareLogs.count()).toBe(0)
  })

  it('upserts and clears meals per date + slot', async () => {
    await setMeal('2026-12-05', 'lunch', 'ข้าวผัด')
    await setMeal('2026-12-05', 'lunch', 'สลัด')
    expect((await db.meals.toArray()).map((m) => m.text)).toEqual(['สลัด'])
    await setMeal('2026-12-05', 'lunch', '  ')
    expect(await db.meals.count()).toBe(0)
  })

  it('clears bought groceries only', async () => {
    await createGrocery({ name: 'ไข่', done: true })
    await createGrocery({ name: 'นม' })
    const removed = await clearBoughtGroceries()
    expect(removed.map((g) => g.name)).toEqual(['ไข่'])
    expect((await db.groceryItems.toArray()).map((g) => g.name)).toEqual(['นม'])
  })

  it('round-trips new tables through backup', async () => {
    await createSelfCareItem({ group: 'ผิว', name: 'กันแดด' })
    await setMeal('2026-12-05', 'dinner', 'ต้มยำ')
    const bundle = await exportBundle()
    await db.selfCareItems.clear()
    await db.meals.clear()
    const parsed = parseBundle(JSON.stringify(bundle))
    expect(parsed.report.ok).toBe(true)
    await importBundle(parsed, 'merge')
    expect(await db.selfCareItems.count()).toBe(1)
    expect(await db.meals.count()).toBe(1)
  })
})
