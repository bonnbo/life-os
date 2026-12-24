/**
 * Notifications are *derived* from data (no background jobs needed):
 * each has a deterministic id so read / dismissed state can be stored.
 */
import type { Goal, Habit, HabitLog, HealthLog, Milestone, NotificationState, Settings, Task, WeeklyReview } from '@/domain/schemas'
import { goalPace, isHabitDone, isHabitScheduled, isOverdue, logIndex, isHealthCheckedIn } from '@/lib/analytics'
import { addDays, diffDays, endOfWeek, relativeDay, startOfWeek, timeToMinutes, type LocalDate } from '@/lib/date'

export interface AppNotification {
  id: string
  tone: 'warning' | 'info' | 'success'
  title: string
  body: string
  to: string
  read: boolean
}

export interface NotificationInput {
  tasks: Task[]
  habits: Habit[]
  habitLogs: HabitLog[]
  goals: Goal[]
  milestones: Milestone[]
  healthLogs: HealthLog[]
  reviews: WeeklyReview[]
  states: NotificationState[]
  settings: Settings
  today: LocalDate
  nowTime: string
  hasData: boolean
  /** this month's categories at/over the warning level */
  budget?: { id: string; name: string; status: 'warn' | 'over'; pct: number; spent: number; budget: number; month: string }[]
}

export function deriveNotifications(i: NotificationInput): AppNotification[] {
  const out: Omit<AppNotification, 'read'>[] = []
  const now = timeToMinutes(i.nowTime)

  // Overdue tasks (one grouped notification, keyed by the set size per day)
  const overdue = i.tasks.filter((t) => isOverdue(t, i.today))
  if (overdue.length) {
    out.push({
      id: `tasks-overdue:${i.today}`,
      tone: 'warning',
      title: `งานเลยกำหนด ${overdue.length} งาน`,
      body: overdue
        .slice(0, 3)
        .map((t) => t.title)
        .join(', ') + (overdue.length > 3 ? ' …' : ''),
      to: '/planner?filter=overdue',
    })
  }

  // Timed tasks starting within 30 minutes
  for (const t of i.tasks) {
    if (t.status === 'completed' || t.date !== i.today || !t.startTime) continue
    const diff = timeToMinutes(t.startTime) - now
    if (diff >= 0 && diff <= 30) {
      out.push({ id: `task-soon:${t.id}:${t.date}:${t.startTime}`, tone: 'info', title: `อีก ${diff} นาที: ${t.title}`, body: `เริ่ม ${t.startTime}`, to: '/planner?view=day' })
    }
  }

  // High-priority tasks due today
  const highToday = i.tasks.filter((t) => t.date === i.today && t.priority === 'high' && t.status !== 'completed')
  if (highToday.length) {
    out.push({
      id: `tasks-high-today:${i.today}`,
      tone: 'info',
      title: `งานสำคัญวันนี้ ${highToday.length} งาน`,
      body: highToday.slice(0, 3).map((t) => t.title).join(', '),
      to: '/planner',
    })
  }

  // Goal deadlines within 7 days / behind schedule
  for (const g of i.goals) {
    if (g.status !== 'active' || !g.deadline) continue
    const pace = goalPace(g, i.milestones, i.today)
    const left = diffDays(i.today, g.deadline)
    if (left >= 0 && left <= 7 && pace.progress < 1) {
      out.push({
        id: `goal-deadline:${g.id}:${g.deadline}`,
        tone: 'warning',
        title: `ใกล้ deadline: ${g.title}`,
        body: `ครบกำหนด${relativeDay(g.deadline, i.today)} · ความคืบหน้า ${Math.round(pace.progress * 100)}%`,
        to: `/goals?id=${g.id}`,
      })
    } else if (pace.health === 'behind' || pace.health === 'overdue') {
      out.push({
        id: `goal-behind:${g.id}:${startOfWeek(i.today, i.settings.weekStartsOn)}`,
        tone: 'warning',
        title: pace.health === 'overdue' ? `เลย deadline: ${g.title}` : `เป้าหมายล่าช้ากว่าแผน: ${g.title}`,
        body: `ความคืบหน้า ${Math.round(pace.progress * 100)}% (ควรอยู่ที่ ~${Math.round((pace.expected ?? 1) * 100)}%)`,
        to: `/goals?id=${g.id}`,
      })
    }
  }

  // Habit reminder in the evening
  if (now >= 18 * 60) {
    const idx = logIndex(i.habitLogs)
    const pending = i.habits.filter((h) => !h.archived && isHabitScheduled(h, i.today) && !isHabitDone(h, idx, i.today))
    if (pending.length) {
      out.push({
        id: `habits-evening:${i.today}`,
        tone: 'info',
        title: `ยังเหลือนิสัยวันนี้ ${pending.length} อย่าง`,
        body: pending.slice(0, 3).map((h) => `${h.icon} ${h.name}`).join(', '),
        to: '/habits',
      })
    }
  }

  // Health check-in reminder
  if (now >= 10 * 60 && !i.healthLogs.some((l) => l.date === i.today && isHealthCheckedIn(l))) {
    out.push({ id: `health-checkin:${i.today}`, tone: 'info', title: 'เช็กอินสุขภาพวันนี้', body: 'บันทึกการนอน พลังงาน และสมาธิ', to: '/health?checkin=1' })
  }

  // Weekly review on the last day of the week (and the first day of next week)
  const ws = startOfWeek(i.today, i.settings.weekStartsOn)
  const we = endOfWeek(i.today, i.settings.weekStartsOn)
  const prevWs = addDays(ws, -7)
  if (i.today === we && !i.reviews.some((r) => r.weekStart === ws)) {
    out.push({ id: `weekly-review:${ws}`, tone: 'info', title: 'ถึงเวลาทบทวนสัปดาห์', body: 'ใช้เวลา 5 นาทีสรุปสิ่งที่ทำได้และสิ่งที่จะปรับ', to: '/review' })
  } else if (i.today === ws && i.hasData && !i.reviews.some((r) => r.weekStart === prevWs)) {
    out.push({ id: `weekly-review:${prevWs}`, tone: 'info', title: 'ยังไม่ได้ทบทวนสัปดาห์ที่แล้ว', body: 'สรุปสัปดาห์ที่ผ่านมาก่อนเริ่มสัปดาห์ใหม่', to: `/review?week=${prevWs}` })
  }

  // Budget alerts (money)
  for (const b of i.budget ?? []) {
    out.push({
      id: `budget:${b.id}:${b.month}:${b.status}`,
      tone: 'warning',
      title: b.status === 'over' ? `เกินงบ: ${b.name}` : `${b.name} ใช้ไป ${Math.round(b.pct * 100)}% ของงบ`,
      body: `${b.spent.toLocaleString()} / ${b.budget.toLocaleString()} บาท`,
      to: '/money',
    })
  }

  // Backup reminder
  if (i.hasData) {
    const last = i.settings.lastBackupAt?.slice(0, 10)
    if (!last || diffDays(last, i.today) >= 14) {
      out.push({
        id: `backup:${ws}`,
        tone: 'warning',
        title: 'ควรสำรองข้อมูล',
        body: last ? `สำรองล่าสุดเมื่อ ${relativeDay(last, i.today)}` : 'ยังไม่เคย Export ข้อมูลเก็บไว้นอกเบราว์เซอร์',
        to: '/settings#backup',
      })
    }
  }

  const states = new Map(i.states.map((s) => [s.id, s]))
  return out
    .filter((n) => !states.get(n.id)?.dismissedAt)
    .map((n) => ({ ...n, read: !!states.get(n.id)?.readAt }))
}
