import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from '@/db/db'
import { useApp } from '@/app/AppProvider'
import { nowISO, nowTime } from '@/lib/date'
import { deriveNotifications, type AppNotification } from './notifications'
import { monthSummary } from '@/lib/money'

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
    const month = today.slice(0, 7)
    const [expenses, categories] = await Promise.all([db.expenses.where('paidAt').between(`${month}-01`, `${month}-31T23:59`, true, true).toArray(), db.expenseCategories.toArray()])
    return { tasks, habits, habitLogs, goals, milestones, healthLogs, reviews, states, expenses, categories, month, hasData: tasks.length + habits.length + goals.length + notes + expenses.length > 0 }
  }, [today])

  return useMemo(() => {
    if (!data) return undefined
    void minute // recompute every minute
    const m = settings.money
    const sum = monthSummary({ month: data.month, expenses: data.expenses, categories: data.categories, income: null, baseIncome: m.baseIncome, surplusSaveRate: m.surplusSaveRate, warnAt: m.warnAt })
    const budget = sum.rows
      .filter((r) => r.status === 'warn' || r.status === 'over')
      .map((r) => ({ id: r.category.id, name: r.category.name, status: r.status as 'warn' | 'over', pct: r.pct ?? 1, spent: r.spent, budget: r.budget, month: data.month }))
    return deriveNotifications({ ...data, budget, settings, today, nowTime: nowTime() })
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
