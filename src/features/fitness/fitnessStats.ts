import type { Workout } from '@/domain/life'

export function weekSummary(list: Workout[]) {
  return {
    sessions: list.length,
    minutes: list.reduce((s, w) => s + w.minutes, 0),
    activeDays: new Set(list.map((w) => w.date)).size,
  }
}
