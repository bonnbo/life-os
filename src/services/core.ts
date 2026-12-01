import type { z } from 'zod'
import { nowISO } from '@/lib/date'
import { uid } from '@/lib/utils'

/** Thrown when input fails schema validation. `fields` maps field → message. */
export class ValidationError extends Error {
  fields: Record<string, string>
  constructor(fields: Record<string, string>) {
    const first = Object.values(fields)[0] ?? 'ข้อมูลไม่ถูกต้อง'
    super(first)
    this.name = 'ValidationError'
    this.fields = fields
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`ไม่พบ${what} (อาจถูกลบไปแล้ว)`)
    this.name = 'NotFoundError'
  }
}

export function parseOrThrow<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data)
  if (!r.success) {
    const fields: Record<string, string> = {}
    for (const issue of r.error.issues) {
      const key = issue.path.join('.') || '_'
      if (!fields[key]) fields[key] = issue.message
    }
    throw new ValidationError(fields)
  }
  return r.data
}

/** Build a new entity: assigns id + timestamps, applies schema defaults, validates. */
export function buildEntity<S extends z.ZodType>(schema: S, input: object): z.output<S> {
  const now = nowISO()
  return parseOrThrow(schema, { id: uid(), createdAt: now, updatedAt: now, ...input })
}

/** Merge a patch into an existing entity, bump updatedAt, validate. */
export function mergeEntity<S extends z.ZodType>(schema: S, existing: object, patch: object): z.output<S> {
  return parseOrThrow(schema, {
    ...existing,
    ...patch,
    id: (existing as { id: string }).id,
    createdAt: (existing as { createdAt: string }).createdAt,
    updatedAt: nowISO(),
  })
}
