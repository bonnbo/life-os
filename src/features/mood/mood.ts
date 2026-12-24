import type { HealthLog } from '@/domain/schemas'

/** Mood scale 1–5, worst → best. */
export const MOODS = [
  { value: 1, emoji: '😫', label: 'แย่มาก', color: '#c4484c' },
  { value: 2, emoji: '😔', label: 'ไม่ค่อยดี', color: '#e89aa0' },
  { value: 3, emoji: '😐', label: 'เฉย ๆ', color: '#d8cbb8' },
  { value: 4, emoji: '🙂', label: 'ดี', color: '#7fae86' },
  { value: 5, emoji: '🤩', label: 'ดีมาก', color: '#ef8a3c' },
] as const

export type MoodValue = (typeof MOODS)[number]['value']

export const moodOf = (v: number | null | undefined) => (v ? MOODS.find((m) => m.value === v) : undefined)

/** Summary of a set of logs: count, average and most frequent mood. */
export function moodStats(logs: Pick<HealthLog, 'date' | 'mood'>[]) {
  const rated = logs.filter((l) => l.mood != null).sort((a, b) => a.date.localeCompare(b.date))
  const count = rated.length
  const avg = count ? rated.reduce((s, l) => s + (l.mood ?? 0), 0) / count : null
  const freq = new Map<number, number>()
  for (const l of rated) freq.set(l.mood!, (freq.get(l.mood!) ?? 0) + 1)
  let top: number | null = null
  for (const [v, n] of freq) if (top == null || n > (freq.get(top) ?? 0) || (n === freq.get(top) && v > top)) top = v
  return { count, avg, top, freq }
}
