import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import { useToast } from '@/components/feedback'
import { celebrate } from '@/lib/celebrate'
import { computeXp, GARDEN_ITEMS, levelOf, warmth } from './garden'

const SEEN = 'lifeos.garden.seenLevel'

/** Live garden state for `day`, derived from everything already logged. */
export function useGarden(day: string) {
  const data = useLiveQuery(async () => {
    const [tasks, habits, habitLogs, health, workouts, careLogs] = await Promise.all([
      db.tasks.where('status').equals('completed').toArray(),
      db.habits.toArray(),
      db.habitLogs.toArray(),
      db.healthLogs.toArray(),
      db.workouts.toArray(),
      db.selfCareLogs.toArray(),
    ])
    return computeXp({ tasks, habits, habitLogs, health, workouts, careLogs }, day)
  }, [day])
  if (!data) return null
  const lv = levelOf(data.all.total)
  return {
    xp: data.all,
    today: data.today,
    ...lv,
    warmth: warmth(data.today.total),
    unlocked: GARDEN_ITEMS.filter((i) => i.level <= lv.level),
    next: GARDEN_ITEMS.find((i) => i.level > lv.level) ?? null,
  }
}

/** Celebrate once when the level goes up (remembered per device). */
export function useLevelUpCheer(level: number | undefined) {
  const toast = useToast()
  useEffect(() => {
    if (!level) return
    let seen = 0
    try {
      seen = Number(localStorage.getItem(SEEN) ?? 0)
      localStorage.setItem(SEEN, String(Math.max(seen, level)))
    } catch {
      return
    }
    if (seen && level > seen) {
      const item = GARDEN_ITEMS.find((i) => i.level === level)
      celebrate()
      toast.success(item ? `เลเวลอัปเป็น Lv.${level}! สวนได้ ${item.emoji} ${item.name}` : `เลเวลอัปเป็น Lv.${level}! 🎉`)
    }
  }, [level, toast])
}
