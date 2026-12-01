import { db } from '@/db/db'
import { HealthLogSchema, type HealthLog } from '@/domain/schemas'
import { buildEntity, mergeEntity } from './core'

export type HealthInput = Partial<Omit<HealthLog, 'id' | 'createdAt' | 'updatedAt' | 'date'>>

/** One check-in per day: creates or updates the log for `date`. */
export async function upsertHealthLog(date: string, input: HealthInput): Promise<HealthLog> {
  return db.transaction('rw', db.healthLogs, async () => {
    const existing = await db.healthLogs.where('date').equals(date).first()
    const next = existing ? mergeEntity(HealthLogSchema, existing, input) : buildEntity(HealthLogSchema, { ...input, date })
    await db.healthLogs.put(next)
    return next
  })
}

export async function deleteHealthLog(id: string) {
  await db.healthLogs.delete(id)
}
