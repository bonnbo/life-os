/**
 * Routine modules: Self-care, Fitness, Groceries & meal plan.
 */
import { z } from 'zod'
import { isLocalDate } from '@/lib/date'

const localDate = z.string().refine(isLocalDate, { message: 'วันที่ไม่ถูกต้อง' })
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'เวลาไม่ถูกต้อง (HH:mm)')
const base = { id: z.string().min(1), createdAt: z.string().min(10), updatedAt: z.string().min(10) }

/* ---------------- Self-care ---------------- */
export const SelfCareItemSchema = z.object({
  ...base,
  /** Routine group, e.g. "ผิวตอนเช้า", "ผิวก่อนนอน", "ผม" */
  group: z.string().trim().min(1, 'กรุณาใส่ชื่อรูทีน').max(40),
  name: z.string().trim().min(1, 'กรุณาใส่ชื่อขั้นตอน').max(80),
  note: z.string().trim().max(200).default(''),
  /** Days of week (0=Sun…6=Sat) */
  days: z.array(z.number().int().min(0).max(6)).min(1).default([0, 1, 2, 3, 4, 5, 6]),
  order: z.number().default(0),
  archived: z.boolean().default(false),
})
export type SelfCareItem = z.infer<typeof SelfCareItemSchema>

export const SelfCareLogSchema = z.object({ ...base, itemId: z.string().min(1), date: localDate })
export type SelfCareLog = z.infer<typeof SelfCareLogSchema>

/* ---------------- Fitness ---------------- */
export const INTENSITIES = ['easy', 'moderate', 'hard'] as const
export type Intensity = (typeof INTENSITIES)[number]
export const INTENSITY_LABEL: Record<Intensity, string> = { easy: 'เบา', moderate: 'กลาง', hard: 'หนัก' }

export const WorkoutSchema = z.object({
  ...base,
  date: localDate,
  time: time.nullable().default(null),
  type: z.string().trim().min(1, 'กรุณาเลือกประเภท').max(40),
  minutes: z.number().int().min(1, 'อย่างน้อย 1 นาที').max(1440, 'ไม่เกิน 24 ชม.'),
  distanceKm: z.number().min(0).max(1000).nullable().default(null),
  intensity: z.enum(INTENSITIES).default('moderate'),
  notes: z.string().trim().max(500).default(''),
})
export type Workout = z.infer<typeof WorkoutSchema>

/* ---------------- Groceries & meals ---------------- */
export const GroceryItemSchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'กรุณาใส่ชื่อของ').max(80),
  qty: z.string().trim().max(30).default(''),
  section: z.string().trim().max(30).default(''),
  done: z.boolean().default(false),
})
export type GroceryItem = z.infer<typeof GroceryItemSchema>

export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner'] as const
export type MealSlot = (typeof MEAL_SLOTS)[number]
export const MEAL_LABEL: Record<MealSlot, string> = { breakfast: 'เช้า', lunch: 'กลางวัน', dinner: 'เย็น' }

export const MealSchema = z.object({
  ...base,
  date: localDate,
  slot: z.enum(MEAL_SLOTS),
  text: z.string().trim().min(1).max(120),
})
export type Meal = z.infer<typeof MealSchema>

/* ---------------- Notebook ---------------- */
export const PageSchema = z.object({
  ...base,
  title: z.string().trim().max(120).default(''),
  /** sanitized HTML (see lib/sanitize.ts) */
  html: z.string().max(500_000, 'หน้านี้ยาวเกินไป').default(''),
  pinned: z.boolean().default(false),
})
export type Page = z.infer<typeof PageSchema>
