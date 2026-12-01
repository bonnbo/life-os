import { db } from '@/db/db'
import { NoteSchema, type Note } from '@/domain/schemas'
import { today } from '@/lib/date'
import { buildEntity, mergeEntity, NotFoundError } from './core'

export type NoteInput = Partial<Omit<Note, 'id' | 'createdAt' | 'updatedAt'>>

export function normalizeTags(tags: string[] | string): string[] {
  const list = Array.isArray(tags) ? tags : tags.split(/[,\n]/)
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const t = raw.trim().replace(/^#/, '').slice(0, 30)
    const k = t.toLocaleLowerCase('th')
    if (t && !seen.has(k)) {
      seen.add(k)
      out.push(t)
    }
  }
  return out.slice(0, 20)
}

export async function createNote(input: NoteInput): Promise<Note> {
  const note = buildEntity(NoteSchema, { date: today(), ...input, tags: normalizeTags(input.tags ?? []) })
  await db.notes.add(note)
  return note
}

export async function updateNote(id: string, patch: Partial<Note>) {
  const prev = await db.notes.get(id)
  if (!prev) throw new NotFoundError('โน้ต')
  const next = mergeEntity(NoteSchema, prev, patch.tags ? { ...patch, tags: normalizeTags(patch.tags) } : patch)
  await db.notes.put(next)
  return next
}

export function toggleFavorite(n: Note) {
  return updateNote(n.id, { favorite: !n.favorite })
}

export async function deleteNote(id: string) {
  await db.notes.delete(id)
}
