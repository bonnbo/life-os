import { db } from '@/db/db'
import { TaskSchema, type Task, type TaskStatus } from '@/domain/schemas'
import { nowISO } from '@/lib/date'
import { buildEntity, mergeEntity, NotFoundError } from './core'
import { addException } from './recurrences'

export type TaskInput = Partial<Omit<Task, 'id' | 'createdAt' | 'updatedAt'>> & { title: string }

function withCompletion<T extends Partial<Task>>(t: T, prev?: Task): T {
  if (t.status === undefined) return t
  if (t.status === 'completed') {
    return { ...t, completedAt: prev?.status === 'completed' ? prev.completedAt : nowISO() }
  }
  return { ...t, completedAt: null }
}

export async function createTask(input: TaskInput): Promise<Task> {
  const task = buildEntity(TaskSchema, withCompletion({ status: 'pending', ...input }))
  await db.tasks.add(task)
  return task
}

export async function updateTask(id: string, patch: Partial<Task>): Promise<Task> {
  const prev = await db.tasks.get(id)
  if (!prev) throw new NotFoundError('งาน')
  const next = mergeEntity(TaskSchema, prev, withCompletion(patch, prev))
  await db.tasks.put(next)
  return next
}

export function setTaskStatus(id: string, status: TaskStatus) {
  return updateTask(id, { status })
}

export async function toggleTaskDone(task: Task) {
  return setTaskStatus(task.id, task.status === 'completed' ? 'pending' : 'completed')
}

/** Deleting a generated (recurring) task records an exception so it is not recreated. */
export async function deleteTask(id: string) {
  await db.transaction('rw', db.tasks, db.recurrences, async () => {
    const t = await db.tasks.get(id)
    if (!t) return
    if (t.seriesId && t.seriesDate) await addException(t.seriesId, t.seriesDate)
    await db.tasks.delete(id)
  })
}

export async function duplicateTask(id: string) {
  const t = await db.tasks.get(id)
  if (!t) throw new NotFoundError('งาน')
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = t
  void _id; void _c; void _u
  return createTask({ ...rest, title: `${t.title} (สำเนา)`, status: 'pending', completedAt: null, seriesId: null, seriesDate: null })
}
