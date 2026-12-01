import { db } from '@/db/db'
import { WeeklyReviewSchema, type WeeklyReview } from '@/domain/schemas'
import { buildEntity, mergeEntity } from './core'

export type ReviewInput = Partial<Omit<WeeklyReview, 'id' | 'createdAt' | 'updatedAt' | 'weekStart'>>

export async function upsertWeeklyReview(weekStart: string, input: ReviewInput) {
  return db.transaction('rw', db.weeklyReviews, async () => {
    const existing = await db.weeklyReviews.where('weekStart').equals(weekStart).first()
    const next = existing
      ? mergeEntity(WeeklyReviewSchema, existing, input)
      : buildEntity(WeeklyReviewSchema, { ...input, weekStart })
    await db.weeklyReviews.put(next)
    return next
  })
}

export async function deleteWeeklyReview(id: string) {
  await db.weeklyReviews.delete(id)
}
