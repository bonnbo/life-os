import { describe, expect, it } from 'vitest'
import { mergeTombs, planTable, tombKey, type Row } from './merge'

const row = (id: string, updatedAt: string, extra: Record<string, unknown> = {}): Row => ({ id, updatedAt, createdAt: updatedAt, ...extra })
const T1 = '2026-12-01T00:00:00.000Z'
const T2 = '2026-12-02T00:00:00.000Z'
const T3 = '2026-12-03T00:00:00.000Z'

describe('planTable', () => {
  it('adds new remote rows and keeps newer local edits', () => {
    const plan = planTable('workouts', [row('a', T2, { minutes: 30 })], [row('a', T1, { minutes: 10 }), row('b', T1)], new Map())
    expect(plan.put.map((r) => r.id)).toEqual(['b'])
    expect(plan.remove).toEqual([])
  })

  it('takes the newer remote edit', () => {
    const plan = planTable('workouts', [row('a', T1, { minutes: 10 })], [row('a', T2, { minutes: 45 })], new Map())
    expect(plan.put).toEqual([row('a', T2, { minutes: 45 })])
  })

  it('applies a tombstone unless the row was edited afterwards', () => {
    const tombs = new Map([
      [tombKey('workouts', 'a'), T2],
      [tombKey('workouts', 'b'), T2],
    ])
    const plan = planTable('workouts', [row('a', T1), row('b', T3)], [row('a', T1)], tombs)
    expect(plan.remove).toEqual(['a'])
    expect(plan.put).toEqual([])
  })

  it('does not resurrect a remote row deleted here', () => {
    const plan = planTable('workouts', [], [row('a', T1)], new Map([[tombKey('workouts', 'a'), T2]]))
    expect(plan.put).toEqual([])
  })

  it('merges twins that share a natural key (newer wins, loser tombstoned)', () => {
    const local = [row('l1', T1, { habitId: 'h', date: '2026-12-01' })]
    const remote = [row('r1', T2, { habitId: 'h', date: '2026-12-01' })]
    const plan = planTable('habitLogs', local, remote, new Map())
    expect(plan.put.map((r) => r.id)).toEqual(['r1'])
    expect(plan.remove).toEqual(['l1'])
    expect(plan.tombs).toEqual(['l1'])
  })

  it('keeps the local twin when it is newer and tombstones the remote one', () => {
    const local = [row('l1', T2, { habitId: 'h', date: '2026-12-01' })]
    const remote = [row('r1', T1, { habitId: 'h', date: '2026-12-01' })]
    const plan = planTable('habitLogs', local, remote, new Map())
    expect(plan.put).toEqual([])
    expect(plan.remove).toEqual([])
    expect(plan.tombs).toEqual(['r1'])
  })

  it('picks the same winner on both devices when timestamps tie', () => {
    const a = row('aaa', T1, { seriesId: 's', seriesDate: '2026-12-05' })
    const b = row('bbb', T1, { seriesId: 's', seriesDate: '2026-12-05' })
    const onA = planTable('tasks', [a], [b], new Map())
    const onB = planTable('tasks', [b], [a], new Map())
    expect(onA.put).toEqual([]) // a stays
    expect(onB.put.map((r) => r.id)).toEqual(['aaa'])
    expect(onB.remove).toEqual(['bbb'])
  })

  it('maps duplicate seeded categories by name and reports the replacement', () => {
    const plan = planTable('expenseCategories', [row('x', T1, { name: 'ค่าอาหาร' })], [row('seed-cat-0', T2, { name: 'ค่าอาหาร' })], new Map())
    expect(plan.replaced.get('x')).toBe('seed-cat-0')
  })

  it('does not merge ordinary tasks that merely look alike', () => {
    const plan = planTable('tasks', [row('a', T1, { title: 'x', seriesId: null })], [row('b', T1, { title: 'x', seriesId: null })], new Map())
    expect(plan.put.map((r) => r.id)).toEqual(['b'])
    expect(plan.remove).toEqual([])
  })
})

describe('mergeTombs', () => {
  it('keeps the latest deletion and prunes old entries', () => {
    const m = mergeTombs(
      [
        [['t:a', T1], ['t:old', '2026-01-01T00:00:00.000Z']],
        [['t:a', T2]],
      ],
      '2026-06-01T00:00:00.000Z',
    )
    expect([...m]).toEqual([['t:a', T2]])
  })
})
