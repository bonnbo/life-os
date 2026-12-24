/**
 * Device (system) notifications.
 *
 * `dueReminders` is pure: given data + clock it returns which reminders are
 * due now. Each has a stable id; `deliverReminders` records ids in
 * `reminderLog` *before* showing, so a reminder fires once even with several
 * tabs open. Reminders only fire while the app (or its tab) is running –
 * real background push needs a push server (future phase).
 */
import type { Habit, HabitLog, HealthLog, Settings, Task } from '@/domain/schemas'
import { db } from '@/db/db'
import { isHabitDone, isHabitScheduled, isOverdue, logIndex, isHealthCheckedIn } from '@/lib/analytics'
import { addDays, nowISO, timeToMinutes, type LocalDate } from '@/lib/date'

export interface DeviceReminder {
  id: string
  title: string
  body: string
  url: string
}

export interface ReminderInput {
  tasks: Task[]
  habits: Habit[]
  habitLogs: HabitLog[]
  healthLogs: HealthLog[]
  prefs: Settings['deviceNotifications']
  today: LocalDate
  nowTime: string
}

/** How long after the scheduled time a missed reminder may still fire (app opened late). */
const TASK_GRACE = 5
const DAILY_GRACE = 180

function inWindow(now: number, at: number, grace: number) {
  return now >= at && now < at + grace
}

export function dueReminders(i: ReminderInput): DeviceReminder[] {
  const out: DeviceReminder[] = []
  const now = timeToMinutes(i.nowTime)
  const p = i.prefs

  // 1) Task start reminders
  for (const t of i.tasks) {
    if (t.date !== i.today || !t.startTime || t.status === 'completed') continue
    const start = timeToMinutes(t.startTime)
    const at = start - p.taskLeadMinutes
    if (now >= at && now < start + TASK_GRACE) {
      const mins = start - now
      out.push({
        id: `task:${t.id}:${t.date}:${t.startTime}`,
        title: mins > 0 ? `อีก ${mins} นาที: ${t.title}` : `ถึงเวลาแล้ว: ${t.title}`,
        body: `${t.startTime}${t.endTime ? `–${t.endTime}` : ''}${t.category ? ` · ${t.category}` : ''}`,
        url: './#/planner?view=day',
      })
    }
  }

  // 2) Morning briefing
  if (p.morningBriefing && inWindow(now, timeToMinutes(p.morningBriefing), DAILY_GRACE)) {
    const todays = i.tasks.filter((t) => t.date === i.today && t.status !== 'completed')
    const overdue = i.tasks.filter((t) => isOverdue(t, i.today)).length
    const high = todays.filter((t) => t.priority === 'high')
    const first = [...todays].sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99'))[0]
    const parts = [`วันนี้มี ${todays.length} งาน${high.length ? ` (สำคัญ ${high.length})` : ''}`]
    if (overdue) parts.push(`เลยกำหนด ${overdue}`)
    if (first) parts.push(`เริ่มที่: ${first.startTime ? first.startTime + ' ' : ''}${first.title}`)
    out.push({ id: `brief:${i.today}`, title: 'สรุปวันนี้ ☀️', body: parts.join(' · '), url: './#/' })
  }

  // 3) Habit reminder – only if something is still pending
  if (p.habitReminder && inWindow(now, timeToMinutes(p.habitReminder), DAILY_GRACE)) {
    const idx = logIndex(i.habitLogs)
    const pending = i.habits.filter((h) => !h.archived && isHabitScheduled(h, i.today) && !isHabitDone(h, idx, i.today))
    if (pending.length) {
      out.push({
        id: `habits:${i.today}`,
        title: `ยังเหลือนิสัยวันนี้ ${pending.length} อย่าง`,
        body: pending.slice(0, 4).map((h) => `${h.icon} ${h.name}`).join(' · '),
        url: './#/habits',
      })
    }
  }

  // 4) Health check-in reminder – only if not yet logged
  if (p.healthReminder && inWindow(now, timeToMinutes(p.healthReminder), DAILY_GRACE) && !i.healthLogs.some((l) => l.date === i.today && isHealthCheckedIn(l))) {
    out.push({ id: `health:${i.today}`, title: 'เช็กอินสุขภาพวันนี้', body: 'บันทึกการนอน พลังงาน และสมาธิ ใช้เวลาไม่ถึง 1 นาที', url: './#/health?checkin=1' })
  }
  return out
}

/* ---------------- delivery (browser) ---------------- */

export function notificationsSupported() {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return notificationsSupported() ? Notification.permission : 'unsupported'
}

export async function requestNotificationPermission() {
  if (!notificationsSupported()) return 'unsupported' as const
  return Notification.requestPermission()
}

export async function showDeviceNotification(r: Pick<DeviceReminder, 'id' | 'title' | 'body' | 'url'>) {
  const opts: NotificationOptions = { body: r.body, tag: r.id, icon: './icons/icon-192.png', badge: './icons/icon-192.png', data: { url: r.url } }
  const reg = await navigator.serviceWorker?.getRegistration?.().catch(() => undefined)
  if (reg) {
    try {
      return await reg.showNotification(r.title, opts) // required on Android / installed PWA
    } catch (e) {
      // some desktop browsers refuse SW notifications – fall back to the page API below
      console.warn('SW notification failed, falling back', e)
    }
  }
  const n = new Notification(r.title, opts)
  n.onclick = () => {
    window.focus()
    window.location.href = r.url
    n.close()
  }
}

/** Show reminders not yet sent. Claim-then-show so only one tab delivers each. */
export async function deliverReminders(list: DeviceReminder[]) {
  let sent = 0
  for (const r of list) {
    try {
      await db.reminderLog.add({ id: r.id, sentAt: nowISO() }) // throws if already claimed
    } catch {
      continue
    }
    try {
      await showDeviceNotification(r)
      sent++
    } catch (e) {
      console.warn('notification failed', e)
    }
  }
  return sent
}

/** Keep the log small: drop entries older than 7 days. */
export async function pruneReminderLog(today: LocalDate) {
  const cutoff = `${addDays(today, -7)}T00:00:00.000Z`
  await db.reminderLog.where('sentAt').below(cutoff).delete()
}
