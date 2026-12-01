import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from '@/db/db'
import { useApp } from '@/app/AppProvider'
import { nowISO, nowTime } from '@/lib/date'
import { deriveNotifications, type AppNotification } from './notifications'

export function useNotifications(): AppNotification[] | undefined {
  const { settings, today, minute } = useApp()
  const data = useLiveQuery(async () => {
    const [tasks, habits, habitLogs, goals, milestones, healthLogs, reviews, states, notes] = await Promise.all([
      db.tasks.toArray(),
      db.habits.toArray(),
      db.habitLogs.where('date').equals(today).toArray(),
      db.goals.toArray(),
      db.milestones.toArray(),
      db.healthLogs.where('date').equals(today).toArray(),
      db.weeklyReviews.toArray(),
      db.notificationState.toArray(),
      db.notes.count(),
    ])
    return { tasks, habits, habitLogs, goals, milestones, healthLogs, reviews, states, hasData: tasks.length + habits.length + goals.length + notes > 0 }
  }, [today])

  return useMemo(() => {
    if (!data) return undefined
    void minute // recompute every minute
    return deriveNotifications({ ...data, settings, today, nowTime: nowTime() })
  }, [data, settings, today, minute])
}

export async function markRead(ids: string[]) {
  const now = nowISO()
  await db.transaction('rw', db.notificationState, async () => {
    for (const id of ids) {
      const s = await db.notificationState.get(id)
      await db.notificationState.put({ id, readAt: s?.readAt ?? now, dismissedAt: s?.dismissedAt ?? null })
    }
  })
}

export async function dismiss(id: string) {
  const now = nowISO()
  const s = await db.notificationState.get(id)
  await db.notificationState.put({ id, readAt: s?.readAt ?? now, dismissedAt: now })
}
