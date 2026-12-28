import { describe, expect, it } from 'vitest'
import { computeXp, GARDEN_ITEMS, levelOf, warmth, xpForLevel } from './garden'

describe('garden xp', () => {
  it('counts XP from finished things and splits out today', () => {
    const { all, today } = computeXp(
      {
        tasks: [
          { status: 'completed', completedAt: null, date: '2026-12-28', top: true },
          { status: 'completed', completedAt: '2026-12-01T10:00:00Z', date: null, top: false },
          { status: 'pending', completedAt: null, date: '2026-12-28', top: true },
        ],
        habits: [{ id: 'w', target: 8 }],
        habitLogs: [
          { habitId: 'w', date: '2026-12-28', count: 8 },
          { habitId: 'w', date: '2026-12-27', count: 3 },
          { habitId: 'gone', date: '2026-12-27', count: 1 },
        ],
        health: [
          { date: '2026-12-28', mood: 4 },
          { date: '2026-12-27', mood: null },
        ],
        workouts: [{ date: '2026-12-26' }],
        careLogs: [{ date: '2026-12-28' }, { date: '2026-12-28' }],
      },
      '2026-12-28',
    )
    expect(all).toEqual({ tasks: 25, habits: 10, mood: 3, workouts: 8, care: 4, total: 50 })
    expect(today.total).toBe(15 + 5 + 3 + 4)
  })

  it('maps XP to levels', () => {
    expect(levelOf(0).level).toBe(1)
    expect(levelOf(39).level).toBe(1)
    expect(levelOf(40).level).toBe(2)
    expect(levelOf(120)).toMatchObject({ level: 3, into: 20, need: 80 })
    expect(xpForLevel(17)).toBe(3950)
    expect(levelOf(5000).level).toBeGreaterThan(16)
  })

  it('has one unlock per level and a clamped warmth', () => {
    expect(new Set(GARDEN_ITEMS.map((i) => i.level)).size).toBe(GARDEN_ITEMS.length)
    expect(warmth(0)).toBe(0)
    expect(warmth(30)).toBe(0.5)
    expect(warmth(500)).toBe(1)
  })
})
