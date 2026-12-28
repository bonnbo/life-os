import { describe, expect, it } from 'vitest'
import { WHEEL_DEFAULT_AREAS, type LifeWheel } from '@/domain/schemas'
import { previousSnapshot, saveSnapshot, wheelAverage, wheelExtremes } from './wheel'

const areas = WHEEL_DEFAULT_AREAS.slice(0, 3)

describe('life wheel', () => {
  it('averages and finds the weakest area', () => {
    const s = { work: 8, money: 4, health: 6 }
    expect(wheelAverage(areas, s)).toBe(6)
    expect(wheelExtremes(areas, s)).toMatchObject({ unfilled: 0 })
    expect(wheelExtremes(areas, s).low?.id).toBe('money')
    expect(wheelExtremes(areas, s).high?.id).toBe('work')
    expect(wheelAverage(areas, {})).toBeNull()
    expect(wheelExtremes(areas, { work: 5 }).unfilled).toBe(2)
  })
  it('keeps one snapshot per day and compares with an earlier one', () => {
    let w: LifeWheel = { areas, scores: { work: 5 }, history: [] }
    w = saveSnapshot(w, '2026-11-01')
    w = saveSnapshot({ ...w, scores: { work: 7 } }, '2026-12-28')
    w = saveSnapshot({ ...w, scores: { work: 8 } }, '2026-12-28')
    expect(w.history).toHaveLength(2)
    expect(w.history[1].scores.work).toBe(8)
    expect(previousSnapshot(w, '2026-12-28')?.date).toBe('2026-11-01')
  })
})
