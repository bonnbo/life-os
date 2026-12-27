import { describe, expect, it } from 'vitest'
import { goodStreak, moodCheer, moodStats } from './mood'

const l = (date: string, mood: number | null) => ({ date, mood })

describe('mood helpers', () => {
  it('finds the longest run of good days', () => {
    expect(goodStreak([l('2026-12-01', 4), l('2026-12-02', 5), l('2026-12-03', 3), l('2026-12-04', 4), l('2026-12-05', 4), l('2026-12-06', 5)])).toBe(3)
    expect(goodStreak([l('2026-11-30', 5), l('2026-12-01', 4)])).toBe(2)
    expect(goodStreak([l('2026-12-01', 2)])).toBe(0)
  })
  it('summarises a month', () => {
    const s = moodStats([l('2026-12-01', 4), l('2026-12-02', 4), l('2026-12-03', 2), l('2026-12-04', null)])
    expect(s.count).toBe(3)
    expect(s.top).toBe(4)
    expect(s.avg).toBeCloseTo(10 / 3)
    expect(moodCheer(null, 0)).toMatch(/ยังไม่มี/)
  })
})
