import { describe, expect, it } from 'vitest'
import type { Goal, Habit, HabitLog, HealthLog, Milestone, Task } from '@/domain/schemas'
import { GoalSchema, HabitSchema, HealthLogSchema, TaskSchema } from '@/domain/schemas'
import { goalPace, goalProgress, habitCompletion, habitStreak, logIndex, pearson, sleepEnergyRelation, taskCompletion } from './analytics'

const meta = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const habit = (p: Partial<Habit> = {}): Habit => HabitSchema.parse({ id: 'h1', name: 'h', startDate: '2026-11-01', ...meta, ...p })
const log = (date: string, count = 1, habitId = 'h1'): HabitLog => ({ id: date + habitId, habitId, date, count, ...meta })
const task = (p: Partial<Task>): Task => TaskSchema.parse({ id: Math.random().toString(), title: 't', ...meta, ...p })

describe('habit analytics', () => {
  it('counts the current streak and keeps it alive when today is not done yet', () => {
    const h = habit()
    const idx = logIndex([log('2026-11-27'), log('2026-11-28'), log('2026-11-29'), log('2026-11-30')])
    expect(habitStreak(h, idx, '2026-12-01')).toEqual({ current: 4, best: 4 })
  })

  it('breaks the streak on a missed scheduled day and tracks best', () => {
    const h = habit()
    const idx = logIndex([log('2026-11-20'), log('2026-11-21'), log('2026-11-22'), log('2026-11-29'), log('2026-11-30'), log('2026-12-01')])
    expect(habitStreak(h, idx, '2026-12-01')).toEqual({ current: 3, best: 3 })
    const idx2 = logIndex([log('2026-11-20'), log('2026-11-21'), log('2026-11-22'), log('2026-11-23'), log('2026-11-30')])
    expect(habitStreak(h, idx2, '2026-12-01')).toEqual({ current: 1, best: 4 })
  })

  it('skips unscheduled days (Mon/Wed/Fri habit)', () => {
    const h = habit({ days: [1, 3, 5] })
    // 2026-11-23 Mon, 25 Wed, 27 Fri, 30 Mon
    const idx = logIndex([log('2026-11-23'), log('2026-11-25'), log('2026-11-27'), log('2026-11-30')])
    expect(habitStreak(h, idx, '2026-12-01').current).toBe(4)
    const c = habitCompletion(h, idx, '2026-11-23', '2026-11-29')
    expect(c).toEqual({ total: 3, done: 3, rate: 1 })
  })

  it('requires reaching the daily target for multi-count habits', () => {
    const h = habit({ target: 8 })
    const idx = logIndex([log('2026-11-30', 8), log('2026-12-01', 5)])
    const c = habitCompletion(h, idx, '2026-11-30', '2026-12-01')
    expect(c.done).toBe(1)
    expect(c.total).toBe(2)
  })

  it('clips completion to the habit start date', () => {
    const h = habit({ startDate: '2026-11-30' })
    const c = habitCompletion(h, logIndex([log('2026-11-30')]), '2026-11-01', '2026-12-01')
    expect(c.total).toBe(2)
    expect(c.rate).toBe(0.5)
  })
})

describe('task analytics', () => {
  it('computes completion rate for tasks scheduled in range', () => {
    const tasks = [
      task({ date: '2026-12-01', status: 'completed' }),
      task({ date: '2026-12-01', status: 'pending' }),
      task({ date: '2026-12-02', status: 'completed' }),
      task({ date: null, status: 'completed' }),
    ]
    expect(taskCompletion(tasks, '2026-12-01', '2026-12-01')).toEqual({ total: 2, done: 1, rate: 0.5 })
    expect(taskCompletion(tasks, '2026-11-01', '2026-11-30').rate).toBeNull()
  })
})

describe('goal analytics', () => {
  const g = (p: Partial<Goal>): Goal => GoalSchema.parse({ id: 'g1', title: 'g', startDate: '2026-11-01', ...meta, ...p })
  const ms = (done: boolean[]): Milestone[] => done.map((d, i) => ({ id: `m${i}`, goalId: 'g1', title: 'm', done: d, doneAt: null, dueDate: null, order: i, ...meta }))

  it('measures milestone and numeric progress (incl. decreasing targets)', () => {
    expect(goalProgress(g({}), ms([true, false, false, true]))).toBe(0.5)
    expect(goalProgress(g({ progressMode: 'numeric', startValue: 0, targetValue: 100, currentValue: 25 }), [])).toBe(0.25)
    // weight loss: 80 → 70, now 75 = 50%
    expect(goalProgress(g({ progressMode: 'numeric', startValue: 80, targetValue: 70, currentValue: 75 }), [])).toBe(0.5)
    expect(goalProgress(g({ progressMode: 'numeric', startValue: 0, targetValue: 10, currentValue: 50 }), [])).toBe(1)
  })

  it('classifies pace against linear expected progress', () => {
    // 30-day goal, 15 days in → expected 50%
    const goal = g({ deadline: '2026-12-01' })
    expect(goalPace(goal, ms([true, false]), '2026-11-16').health).toBe('on_track') // 50%
    expect(goalPace(goal, ms([true, true, true, false, false, false, false, false]), '2026-11-16').health).toBe('at_risk') // 37.5% vs 50%
  })

  it('flags behind and overdue goals', () => {
    const goal = g({ deadline: '2026-12-01' })
    expect(goalPace(goal, ms([false, false]), '2026-11-25').health).toBe('behind')
    const p = goalPace(goal, ms([true, false]), '2026-12-05')
    expect(p.health).toBe('overdue')
    expect(p.daysLeft).toBe(-4)
    expect(goalPace(g({}), [], '2026-12-01').health).toBe('no_deadline')
    expect(goalPace(g({ status: 'completed' }), [], '2026-12-01').progress).toBe(1)
  })
})

describe('health analytics', () => {
  it('computes Pearson correlation', () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1)
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1)
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull()
    expect(pearson([1, 2], [1, 2])).toBeNull()
  })

  it('describes sleep → energy relation only with enough data', () => {
    const mk = (date: string, sleepHours: number, energy: number): HealthLog => HealthLogSchema.parse({ id: date, date, sleepHours, energy, ...meta })
    const few = [mk('2026-11-01', 6, 4), mk('2026-11-02', 8, 8)]
    expect(sleepEnergyRelation(few).strength).toBe('insufficient')
    const many = [mk('2026-11-01', 5, 3), mk('2026-11-02', 6, 5), mk('2026-11-03', 7, 6), mk('2026-11-04', 8, 8), mk('2026-11-05', 8.5, 9), mk('2026-11-06', 6.5, 5)]
    const r = sleepEnergyRelation(many)
    expect(r.strength).toBe('strong')
    expect(r.energyWhenGoodSleep).toBeGreaterThan(r.energyWhenShortSleep!)
  })
})
