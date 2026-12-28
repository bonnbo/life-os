/**
 * My Garden – a little garden that grows with everything you do.
 * XP is derived from existing data (nothing extra is stored), so it syncs for free.
 */
import type { Habit, HabitLog, HealthLog, Task } from '@/domain/schemas'
import type { SelfCareLog, Workout } from '@/domain/life'

export const XP = { task: 10, topTask: 5, habit: 5, mood: 3, workout: 8, care: 2 } as const

export interface XpSource {
  tasks: Pick<Task, 'status' | 'completedAt' | 'date' | 'top'>[]
  habits: Pick<Habit, 'id' | 'target'>[]
  habitLogs: Pick<HabitLog, 'habitId' | 'date' | 'count'>[]
  health: Pick<HealthLog, 'date' | 'mood'>[]
  workouts: Pick<Workout, 'date'>[]
  careLogs: Pick<SelfCareLog, 'date'>[]
}

export interface XpBreakdown {
  tasks: number
  habits: number
  mood: number
  workouts: number
  care: number
  total: number
}

const empty = (): XpBreakdown => ({ tasks: 0, habits: 0, mood: 0, workouts: 0, care: 0, total: 0 })

/** Total XP and the share earned on `day` (by the day each thing belongs to). */
export function computeXp(src: XpSource, day: string): { all: XpBreakdown; today: XpBreakdown } {
  const all = empty()
  const today = empty()
  const add = (k: keyof Omit<XpBreakdown, 'total'>, n: number, d: string | null | undefined) => {
    all[k] += n
    all.total += n
    if (d === day) {
      today[k] += n
      today.total += n
    }
  }
  for (const t of src.tasks) {
    if (t.status !== 'completed') continue
    add('tasks', XP.task + (t.top ? XP.topTask : 0), t.date ?? t.completedAt?.slice(0, 10))
  }
  const target = new Map(src.habits.map((h) => [h.id, h.target]))
  for (const l of src.habitLogs) if (l.count >= (target.get(l.habitId) ?? 1)) add('habits', XP.habit, l.date)
  for (const h of src.health) if (h.mood) add('mood', XP.mood, h.date)
  for (const w of src.workouts) add('workouts', XP.workout, w.date)
  for (const c of src.careLogs) add('care', XP.care, c.date)
  return { all, today }
}

/** Cumulative XP needed to reach each level (index 0 = level 1). */
const THRESHOLDS = [0, 40, 100, 180, 280, 400, 550, 720, 920, 1150, 1400, 1700, 2050, 2450, 2900, 3400]

export function xpForLevel(level: number): number {
  if (level <= 1) return 0
  if (level <= THRESHOLDS.length) return THRESHOLDS[level - 1]
  return THRESHOLDS[THRESHOLDS.length - 1] + (level - THRESHOLDS.length) * 550
}

export function levelOf(xp: number) {
  let level = 1
  while (xpForLevel(level + 1) <= xp) level++
  const base = xpForLevel(level)
  const next = xpForLevel(level + 1)
  return { level, into: xp - base, need: next - base, progress: (xp - base) / (next - base) }
}

export interface GardenItem {
  level: number
  key: string
  emoji: string
  name: string
  /** position in the scene, % of width / height, and size in % of scene width */
  x: number
  y: number
  size: number
}

/** What appears in the garden at each level. Order = unlock order. */
export const GARDEN_ITEMS: GardenItem[] = [
  { level: 1, key: 'sprout', emoji: '🌱', name: 'ต้นกล้าแรก', x: 50, y: 70, size: 7 },
  { level: 2, key: 'tulips', emoji: '🌷', name: 'ทิวลิป', x: 36, y: 73, size: 6.5 },
  { level: 3, key: 'tree', emoji: '🌳', name: 'ต้นไม้ใหญ่', x: 22, y: 62, size: 15 },
  { level: 4, key: 'butterfly', emoji: '🦋', name: 'ผีเสื้อ', x: 62, y: 30, size: 5.5 },
  { level: 5, key: 'pond', emoji: '🪷', name: 'บ่อบัว', x: 68, y: 78, size: 8 },
  { level: 6, key: 'mushroom', emoji: '🍄', name: 'เห็ดน้อย', x: 42, y: 82, size: 5 },
  { level: 7, key: 'sunflower', emoji: '🌻', name: 'ทานตะวัน', x: 80, y: 66, size: 8.5 },
  { level: 8, key: 'house', emoji: '🏡', name: 'บ้านหลังเล็ก', x: 52, y: 56, size: 15 },
  { level: 9, key: 'bee', emoji: '🐝', name: 'ผึ้งงาน', x: 84, y: 34, size: 4.5 },
  { level: 10, key: 'sakura', emoji: '🌸', name: 'ซากุระ', x: 74, y: 62, size: 7 },
  { level: 11, key: 'cat', emoji: '🐈', name: 'แมวประจำสวน', x: 60, y: 83, size: 6.5 },
  { level: 12, key: 'bird', emoji: '🐦', name: 'นกน้อย', x: 30, y: 24, size: 5 },
  { level: 13, key: 'palm', emoji: '🌴', name: 'ต้นมะพร้าว', x: 88, y: 58, size: 11 },
  { level: 14, key: 'rainbow', emoji: '🌈', name: 'สายรุ้ง', x: 68, y: 30, size: 22 },
  { level: 15, key: 'fountain', emoji: '⛲', name: 'น้ำพุ', x: 15, y: 78, size: 9 },
  { level: 16, key: 'balloon', emoji: '🎈', name: 'ลูกโป่ง', x: 14, y: 18, size: 6 },
]

/** 0..1 – how "warm" today is: rises with the XP earned today. */
export function warmth(todayXp: number) {
  return Math.max(0, Math.min(1, todayXp / 60))
}

export function warmthLabel(w: number) {
  if (w >= 1) return 'วันนี้สวนสว่างเต็มที่แล้ว ✨'
  if (w >= 0.6) return 'แดดกำลังอุ่นเลย อีกนิดเดียว ☀️'
  if (w >= 0.25) return 'สวนเริ่มตื่นแล้ว 🌤️'
  if (w > 0) return 'เริ่มมีแสงแดดแล้ว'
  return 'สวนยังหลับอยู่ ทำอะไรสักอย่างเพื่อปลุกสวนกัน 🌙'
}
