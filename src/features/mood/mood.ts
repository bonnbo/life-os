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

/** Longest run of consecutive days rated "good" (≥ 4) within the given logs. */
export function goodStreak(logs: Pick<HealthLog, 'date' | 'mood'>[]): number {
  const good = new Set(logs.filter((l) => (l.mood ?? 0) >= 4).map((l) => l.date))
  let best = 0
  for (const d of good) {
    const prev = new Date(`${d}T00:00:00Z`)
    prev.setUTCDate(prev.getUTCDate() - 1)
    if (good.has(prev.toISOString().slice(0, 10))) continue // not the start of a run
    let n = 0
    const cur = new Date(`${d}T00:00:00Z`)
    while (good.has(cur.toISOString().slice(0, 10))) {
      n++
      cur.setUTCDate(cur.getUTCDate() + 1)
    }
    best = Math.max(best, n)
  }
  return best
}

/** Little encouraging line for the month summary. */
export function moodCheer(avg: number | null, count: number): string {
  if (!count) return 'ยังไม่มีบันทึกเดือนนี้ — เริ่มจากวันนี้กันนะ 🌱'
  if (avg! >= 4.2) return 'เดือนนี้สดใสมาก ๆ เลย ✨'
  if (avg! >= 3.5) return 'ส่วนใหญ่เป็นวันดี ๆ นะ 🌤️'
  if (avg! >= 2.5) return 'มีขึ้นมีลงบ้าง ไม่เป็นไรเลย 🍃'
  return 'เดือนนี้เหนื่อยหน่อย ดูแลตัวเองเยอะ ๆ นะ 🫶'
}
