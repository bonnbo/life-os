import { useEffect } from 'react'
import { db } from '@/db/db'
import { useApp } from '@/app/AppProvider'
import { nowTime } from '@/lib/date'
import { deliverReminders, dueReminders, notificationPermission, pruneReminderLog } from './deviceReminders'

/** Checks once a minute (driven by AppProvider's clock) and delivers due reminders. */
export function useDeviceReminders() {
  const { settings, today, minute } = useApp()
  const prefs = settings.deviceNotifications

  useEffect(() => {
    if (!prefs.enabled || notificationPermission() !== 'granted') return
    let cancelled = false
    ;(async () => {
      const [tasks, habits, habitLogs, healthLogs] = await Promise.all([
        db.tasks.where('date').equals(today).toArray(),
        db.habits.toArray(),
        db.habitLogs.where('date').equals(today).toArray(),
        db.healthLogs.where('date').equals(today).toArray(),
      ])
      // overdue count for the briefing needs older open tasks too
      const overdue = await db.tasks.where('date').below(today).filter((t) => t.status !== 'completed').toArray()
      if (cancelled) return
      const due = dueReminders({ tasks: [...tasks, ...overdue], habits, habitLogs, healthLogs, prefs, today, nowTime: nowTime() })
      if (due.length) await deliverReminders(due)
    })().catch((e) => console.warn('reminder check failed', e))
    return () => {
      cancelled = true
    }
  }, [prefs, today, minute])

  useEffect(() => {
    pruneReminderLog(today).catch(() => undefined)
  }, [today])
}
