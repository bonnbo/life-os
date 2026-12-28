/**
 * Domain model + validation for every entity stored in the database.
 * Every write goes through these schemas (see services/repo.ts), and
 * imported backups are validated against them as well.
 */
import { z } from 'zod'
import { isLocalDate } from '@/lib/date'
import { MoneySettingsSchema } from './money'

const localDate = z.string().refine(isLocalDate, { message: 'วันที่ไม่ถูกต้อง' })
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'เวลาไม่ถูกต้อง (HH:mm)')
const iso = z.string().min(10)
const id = z.string().min(1)
const optText = (max: number) => z.string().trim().max(max, `ยาวเกิน ${max} ตัวอักษร`).optional().default('')

const base = {
  id,
  createdAt: iso,
  updatedAt: iso,
}

/* ---------------- Tasks ---------------- */
export const PRIORITIES = ['high', 'medium', 'low'] as const
export const TASK_STATUSES = ['pending', 'in_progress', 'completed'] as const
export type Priority = (typeof PRIORITIES)[number]
export type TaskStatus = (typeof TASK_STATUSES)[number]

export const TaskSchema = z
  .object({
    ...base,
    title: z.string().trim().min(1, 'กรุณาใส่ชื่องาน').max(200, 'ชื่องานยาวเกินไป'),
    notes: optText(5000),
    date: localDate.nullable().default(null),
    startTime: time.nullable().default(null),
    endTime: time.nullable().default(null),
    priority: z.enum(PRIORITIES).default('medium'),
    status: z.enum(TASK_STATUSES).default('pending'),
    category: z.string().trim().max(40).default(''),
    goalId: z.string().nullable().default(null),
    completedAt: iso.nullable().default(null),
    /** Set when generated from a recurring rule. */
    seriesId: z.string().nullable().default(null),
    /** The occurrence date this instance was generated for (stays put if the task is moved). */
    seriesDate: localDate.nullable().default(null),
    /** Pinned as one of the day's "top 3". */
    top: z.boolean().default(false),
  })
  .superRefine((t, ctx) => {
    if (t.endTime && !t.startTime) {
      ctx.addIssue({ code: 'custom', path: ['startTime'], message: 'ต้องระบุเวลาเริ่มก่อน' })
    }
    if (t.startTime && t.endTime && t.endTime <= t.startTime) {
      ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม' })
    }
    if ((t.startTime || t.endTime) && !t.date) {
      ctx.addIssue({ code: 'custom', path: ['date'], message: 'กำหนดเวลาได้เมื่อระบุวันที่' })
    }
  })
export type Task = z.infer<typeof TaskSchema>

/* ---------------- Recurring tasks ---------------- */
export const RECURRENCE_FREQS = ['daily', 'weekdays', 'weekly', 'monthly'] as const
export type RecurrenceFreq = (typeof RECURRENCE_FREQS)[number]

export const RecurrenceSchema = z
  .object({
    ...base,
    title: z.string().trim().min(1, 'กรุณาใส่ชื่องาน').max(200, 'ชื่องานยาวเกินไป'),
    notes: optText(5000),
    priority: z.enum(PRIORITIES).default('medium'),
    category: z.string().trim().max(40).default(''),
    goalId: z.string().nullable().default(null),
    startTime: time.nullable().default(null),
    endTime: time.nullable().default(null),
    freq: z.enum(RECURRENCE_FREQS).default('daily'),
    /** every N days / weeks / months */
    interval: z.number().int().min(1, 'อย่างน้อย 1').max(52, 'ไม่เกิน 52').default(1),
    /** for weekly: days of week (0=Sun…6=Sat) */
    weekDays: z.array(z.number().int().min(0).max(6)).default([]),
    startDate: localDate,
    endDate: localDate.nullable().default(null),
    /** occurrence dates the user deleted – never regenerate these */
    exceptions: z.array(localDate).default([]),
    /** last occurrence date already materialised as a task */
    generatedThrough: localDate.nullable().default(null),
    active: z.boolean().default(true),
  })
  .superRefine((r, ctx) => {
    if (r.endTime && !r.startTime) ctx.addIssue({ code: 'custom', path: ['startTime'], message: 'ต้องระบุเวลาเริ่มก่อน' })
    if (r.startTime && r.endTime && r.endTime <= r.startTime) ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม' })
    if (r.endDate && r.endDate < r.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม' })
    if (r.freq === 'weekly' && r.weekDays.length === 0) ctx.addIssue({ code: 'custom', path: ['weekDays'], message: 'เลือกอย่างน้อย 1 วัน' })
  })
export type Recurrence = z.infer<typeof RecurrenceSchema>

/* ---------------- Habits ---------------- */
export const HabitSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'กรุณาใส่ชื่อนิสัย').max(80),
  description: optText(500),
  icon: z.string().max(8).default('✅'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#8b7cf6'),
  /** Days of week the habit is scheduled (0=Sun…6=Sat). All 7 = daily. */
  days: z.array(z.number().int().min(0).max(6)).min(1, 'เลือกอย่างน้อย 1 วัน').default([0, 1, 2, 3, 4, 5, 6]),
  /** Number of check-ins per day to count as done (e.g. 8 glasses of water). */
  target: z.number().int().min(1).max(100).default(1),
  unit: z.string().trim().max(20).default(''),
  /** "Avoid" habit (e.g. reduce coffee) – a check-in means you succeeded in avoiding it. */
  isAvoid: z.boolean().default(false),
  startDate: localDate,
  archived: z.boolean().default(false),
  order: z.number().default(0),
})
export type Habit = z.infer<typeof HabitSchema>

export const HabitLogSchema = z.object({
  ...base,
  habitId: id,
  date: localDate,
  count: z.number().int().min(0).max(1000),
})
export type HabitLog = z.infer<typeof HabitLogSchema>

/* ---------------- Goals ---------------- */
export const GOAL_HORIZONS = ['short', 'mid', 'long'] as const
export const GOAL_STATUSES = ['active', 'paused', 'completed', 'abandoned'] as const
export type GoalHorizon = (typeof GOAL_HORIZONS)[number]
export type GoalStatus = (typeof GOAL_STATUSES)[number]

export const GoalSchema = z
  .object({
    ...base,
    title: z.string().trim().min(1, 'กรุณาใส่ชื่อเป้าหมาย').max(150),
    description: optText(3000),
    horizon: z.enum(GOAL_HORIZONS).default('short'),
    category: z.string().trim().max(40).default(''),
    startDate: localDate,
    deadline: localDate.nullable().default(null),
    status: z.enum(GOAL_STATUSES).default('active'),
    /** milestones: progress = done milestones / total. numeric: current / target. */
    progressMode: z.enum(['milestones', 'numeric']).default('milestones'),
    startValue: z.number().default(0),
    targetValue: z.number().nullable().default(null),
    currentValue: z.number().default(0),
    unit: z.string().trim().max(20).default(''),
    completedAt: iso.nullable().default(null),
  })
  .superRefine((g, ctx) => {
    if (g.deadline && g.deadline < g.startDate) {
      ctx.addIssue({ code: 'custom', path: ['deadline'], message: 'Deadline ต้องไม่ก่อนวันเริ่ม' })
    }
    if (g.progressMode === 'numeric') {
      if (g.targetValue === null || !Number.isFinite(g.targetValue)) {
        ctx.addIssue({ code: 'custom', path: ['targetValue'], message: 'กรุณาใส่ค่าเป้าหมาย' })
      } else if (g.targetValue === g.startValue) {
        ctx.addIssue({ code: 'custom', path: ['targetValue'], message: 'ค่าเป้าหมายต้องต่างจากค่าเริ่มต้น' })
      }
    }
  })
export type Goal = z.infer<typeof GoalSchema>

export const MilestoneSchema = z.object({
  ...base,
  goalId: id,
  title: z.string().trim().min(1, 'กรุณาใส่ชื่อ milestone').max(150),
  dueDate: localDate.nullable().default(null),
  done: z.boolean().default(false),
  doneAt: iso.nullable().default(null),
  order: z.number().default(0),
})
export type Milestone = z.infer<typeof MilestoneSchema>

export const GoalLogSchema = z.object({
  ...base,
  goalId: id,
  date: localDate,
  /** For numeric goals: the new current value recorded. */
  value: z.number().nullable().default(null),
  note: optText(1000),
})
export type GoalLog = z.infer<typeof GoalLogSchema>

/* ---------------- Health ---------------- */
const scale = (min: number, max: number) =>
  z.number().int(`ต้องเป็นจำนวนเต็ม`).min(min, `ต่ำสุด ${min}`).max(max, `สูงสุด ${max}`)

export const HealthLogSchema = z.object({
  ...base,
  date: localDate,
  sleepHours: z.number().min(0, 'ต้องไม่ติดลบ').max(24, 'ไม่เกิน 24 ชม.').nullable().default(null),
  sleepQuality: scale(1, 5).nullable().default(null),
  energy: scale(1, 10).nullable().default(null),
  focus: scale(1, 10).nullable().default(null),
  mentalFatigue: scale(1, 10).nullable().default(null),
  weight: z.number().min(20, 'น้ำหนักไม่สมเหตุสมผล').max(400, 'น้ำหนักไม่สมเหตุสมผล').nullable().default(null),
  exerciseMinutes: z.number().int().min(0).max(1440).nullable().default(null),
  exerciseType: z.string().trim().max(60).default(''),
  restMinutes: z.number().int().min(0).max(1440).nullable().default(null),
  /** mood of the day, 1 (awful) – 5 (great) */
  mood: scale(1, 5).nullable().default(null),
  moodNote: optText(200),
  notes: optText(2000),
})
export type HealthLog = z.infer<typeof HealthLogSchema>

/* ---------------- Second Brain ---------------- */
export const NOTE_TYPES = ['note', 'idea', 'learning', 'knowledge'] as const
export type NoteType = (typeof NOTE_TYPES)[number]

export const NoteSchema = z.object({
  ...base,
  title: z.string().trim().max(200).default(''),
  content: z.string().max(50_000, 'เนื้อหายาวเกินไป').default(''),
  type: z.enum(NOTE_TYPES).default('note'),
  category: z.string().trim().max(40).default(''),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
  favorite: z.boolean().default(false),
  pinnedToDashboard: z.boolean().default(false),
  date: localDate,
}).refine((n) => n.title.length > 0 || n.content.trim().length > 0, {
  message: 'กรุณาใส่หัวข้อหรือเนื้อหา',
  path: ['title'],
})
export type Note = z.infer<typeof NoteSchema>

/* ---------------- Weekly Review ---------------- */
export const WeeklyReviewSchema = z.object({
  ...base,
  weekStart: localDate,
  wins: optText(5000),
  challenges: optText(5000),
  improvements: optText(5000),
  nextFocus: optText(5000),
  rating: scale(1, 5).nullable().default(null),
  /** Snapshot of computed metrics at the time of saving (for history). */
  metrics: z.record(z.string(), z.number().nullable()).default({}),
})
export type WeeklyReview = z.infer<typeof WeeklyReviewSchema>

/* ---------------- AI (reserved for future AI integrations) ---------------- */
export const AIInsightSchema = z.object({
  ...base,
  kind: z.string().max(40),
  providerId: z.string().max(40),
  title: z.string().max(200),
  body: z.string().max(10_000),
  periodStart: localDate.nullable().default(null),
  periodEnd: localDate.nullable().default(null),
})
export type AIInsight = z.infer<typeof AIInsightSchema>

/* ---------------- Notifications (state only; content is derived) ---------------- */
export const NotificationStateSchema = z.object({
  id, // deterministic key, e.g. "task-overdue:<taskId>"
  readAt: iso.nullable().default(null),
  dismissedAt: iso.nullable().default(null),
})
export type NotificationState = z.infer<typeof NotificationStateSchema>

/* ---------------- Settings ---------------- */
export const DASHBOARD_WIDGETS = [
  'overview',
  'mood',
  'tasks',
  'schedule',
  'money',
  'habits',
  'goals',
  'health',
  'weekly',
  'insights',
  'notes',
] as const
export type DashboardWidgetId = (typeof DASHBOARD_WIDGETS)[number]

export const WHEEL_DEFAULT_AREAS = [
  { id: 'work', label: 'งาน', icon: '💼', color: '#6b9ac4' },
  { id: 'money', label: 'การเงิน', icon: '💰', color: '#e0a92e' },
  { id: 'health', label: 'สุขภาพ', icon: '💪', color: '#7fae86' },
  { id: 'family', label: 'ครอบครัว', icon: '🏠', color: '#ef8a3c' },
  { id: 'love', label: 'ความสัมพันธ์', icon: '❤️', color: '#e89aa0' },
  { id: 'growth', label: 'การเรียนรู้', icon: '📚', color: '#8b7cf6' },
  { id: 'fun', label: 'พักผ่อน/สนุก', icon: '🎉', color: '#f2c14e' },
  { id: 'mind', label: 'จิตใจ', icon: '🧘', color: '#5fb3b3' },
]
const wheelScores = z.record(z.string(), z.number().min(0).max(10))
export const LifeWheelSchema = z
  .object({
    areas: z
      .array(z.object({ id: z.string().min(1).max(30), label: z.string().trim().min(1).max(30), icon: z.string().max(8), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) }))
      .min(3)
      .max(12)
      .default(WHEEL_DEFAULT_AREAS),
    scores: wheelScores.default({}),
    history: z.array(z.object({ date: localDate, scores: wheelScores })).max(36).default([]),
  })
  .default({ areas: WHEEL_DEFAULT_AREAS, scores: {}, history: [] })
export type LifeWheel = z.infer<typeof LifeWheelSchema>

export const SettingsSchema = z.object({
  id: z.literal('app'),
  userName: z.string().trim().max(40).default(''),
  theme: z.enum(['dark', 'light', 'system']).default('light'),
  timeZone: z.string().default('UTC'),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]).default(1),
  dashboard: z
    .array(z.object({ id: z.enum(DASHBOARD_WIDGETS), visible: z.boolean() }))
    .default(DASHBOARD_WIDGETS.map((id) => ({ id, visible: true }))),
  taskCategories: z.array(z.string().trim().min(1).max(40)).max(50).default(['งาน', 'ส่วนตัว', 'สุขภาพ', 'การเรียนรู้', 'การเงิน']),
  lastBackupAt: iso.nullable().default(null),
  lastAutoSnapshotDate: localDate.nullable().default(null),
  money: MoneySettingsSchema,
  /** Device (system) notifications – fire while the app is open or in the background. */
  deviceNotifications: z
    .object({
      enabled: z.boolean().default(false),
      taskLeadMinutes: z.number().int().min(0).max(120).default(10),
      morningBriefing: time.nullable().default('08:00'),
      habitReminder: time.nullable().default('20:00'),
      healthReminder: time.nullable().default('21:00'),
    })
    .default({ enabled: false, taskLeadMinutes: 10, morningBriefing: '08:00', habitReminder: '20:00', healthReminder: '21:00' }),
  /** Life wheel: how each area of life feels (0–10) + saved snapshots. */
  lifeWheel: LifeWheelSchema,
  updatedAt: iso.optional(),
})
export type Settings = z.infer<typeof SettingsSchema>
