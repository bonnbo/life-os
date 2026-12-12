/** Services for Self-care, Fitness, Groceries & meal plan. */
import { db } from '@/db/db'
import {
  GroceryItemSchema,
  MealSchema,
  PageSchema,
  SelfCareItemSchema,
  SelfCareLogSchema,
  WorkoutSchema,
  type GroceryItem,
  type MealSlot,
  type Page,
  type SelfCareItem,
  type Workout,
} from '@/domain/life'
import { sanitizeHtml } from '@/lib/sanitize'
import { buildEntity, mergeEntity, NotFoundError } from './core'

/* ---------------- Self-care ---------------- */
export type SelfCareInput = Partial<Omit<SelfCareItem, 'id' | 'createdAt' | 'updatedAt'>> & { group: string; name: string }

export async function createSelfCareItem(input: SelfCareInput) {
  const last = await db.selfCareItems.orderBy('order').last()
  const item = buildEntity(SelfCareItemSchema, { order: (last?.order ?? 0) + 1, ...input })
  await db.selfCareItems.add(item)
  return item
}

export async function updateSelfCareItem(id: string, patch: Partial<SelfCareItem>) {
  const prev = await db.selfCareItems.get(id)
  if (!prev) throw new NotFoundError('รายการ')
  const next = mergeEntity(SelfCareItemSchema, prev, patch)
  await db.selfCareItems.put(next)
  return next
}

export async function deleteSelfCareItem(id: string) {
  await db.transaction('rw', db.selfCareItems, db.selfCareLogs, async () => {
    await db.selfCareLogs.where('itemId').equals(id).delete()
    await db.selfCareItems.delete(id)
  })
}

/** Toggle done for a day; returns the new state. */
export async function toggleSelfCare(itemId: string, date: string) {
  return db.transaction('rw', db.selfCareLogs, async () => {
    const existing = await db.selfCareLogs.where('[itemId+date]').equals([itemId, date]).first()
    if (existing) {
      await db.selfCareLogs.delete(existing.id)
      return false
    }
    await db.selfCareLogs.add(buildEntity(SelfCareLogSchema, { itemId, date }))
    return true
  })
}

/* ---------------- Fitness ---------------- */
export type WorkoutInput = Partial<Omit<Workout, 'id' | 'createdAt' | 'updatedAt'>> & { date: string; type: string; minutes: number }

export async function createWorkout(input: WorkoutInput) {
  const w = buildEntity(WorkoutSchema, input)
  await db.workouts.add(w)
  return w
}

export async function updateWorkout(id: string, patch: Partial<Workout>) {
  const prev = await db.workouts.get(id)
  if (!prev) throw new NotFoundError('การออกกำลังกาย')
  const next = mergeEntity(WorkoutSchema, prev, patch)
  await db.workouts.put(next)
  return next
}

export async function deleteWorkout(id: string) {
  await db.workouts.delete(id)
}

/* ---------------- Groceries ---------------- */
export async function createGrocery(input: Partial<Omit<GroceryItem, 'id' | 'createdAt' | 'updatedAt'>> & { name: string }) {
  const g = buildEntity(GroceryItemSchema, input)
  await db.groceryItems.add(g)
  return g
}

export async function updateGrocery(id: string, patch: Partial<GroceryItem>) {
  const prev = await db.groceryItems.get(id)
  if (!prev) throw new NotFoundError('รายการ')
  const next = mergeEntity(GroceryItemSchema, prev, patch)
  await db.groceryItems.put(next)
  return next
}

export async function deleteGrocery(id: string) {
  await db.groceryItems.delete(id)
}

export async function clearBoughtGroceries() {
  const done = await db.groceryItems.filter((g) => g.done).toArray()
  await db.groceryItems.bulkDelete(done.map((g) => g.id))
  return done
}

/** Set (or clear, with empty text) the meal for a date + slot. */
export async function setMeal(date: string, slot: MealSlot, text: string) {
  await db.transaction('rw', db.meals, async () => {
    const existing = await db.meals.where('[date+slot]').equals([date, slot]).first()
    const t = text.trim()
    if (!t) {
      if (existing) await db.meals.delete(existing.id)
      return
    }
    if (existing) await db.meals.put(mergeEntity(MealSchema, existing, { text: t }))
    else await db.meals.add(buildEntity(MealSchema, { date, slot, text: t }))
  })
}

/* ---------------- Notebook ---------------- */
export async function createPage(input: Partial<Pick<Page, 'title' | 'html'>> = {}) {
  const p = buildEntity(PageSchema, { ...input, html: sanitizeHtml(input.html ?? '') })
  await db.pages.add(p)
  return p
}

export async function updatePage(id: string, patch: Partial<Pick<Page, 'title' | 'html' | 'pinned'>>) {
  const prev = await db.pages.get(id)
  if (!prev) throw new NotFoundError('หน้า')
  const next = mergeEntity(PageSchema, prev, patch.html === undefined ? patch : { ...patch, html: sanitizeHtml(patch.html) })
  await db.pages.put(next)
  return next
}

export async function deletePage(id: string) {
  await db.pages.delete(id)
}
