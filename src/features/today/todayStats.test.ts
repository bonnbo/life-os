import { describe, expect, it } from 'vitest'
import { HabitSchema, TaskSchema, type Habit, type Task } from '@/domain/schemas'
import { dayProgress, groupByCategory } from './todayStats'

const now = '2026-12-01T00:00:00.000Z'
const task = (p: Partial<Task>): Task => TaskSchema.parse({ id: Math.random().toString(36), createdAt: now, updatedAt: now, title: 'x', ...p })
const habit = (p: Partial<Habit>): Habit =>
  HabitSchema.parse({ id: Math.random().toString(36), createdAt: now, updatedAt: now, name: 'h', startDate: '2026-11-01', ...p })

const D = '2026-12-05'

describe('dayProgress', () => {
  it('counts tasks, habits and health check-in for the day', () => {
    const h1 = habit({})
    const h2 = habit({ target: 8 })
    const idx = new Map([[`${h1.id}|${D}`, 1], [`${h2.id}|${D}`, 3]])
    const p = dayProgress(
      D,
      [
        task({ date: D, startTime: '06:00', status: 'completed' }),
        task({ date: D, startTime: '09:00' }),
        task({ date: D, status: 'completed' }),
        task({ date: '2026-12-06' }),
      ],
      [h1, h2],
      idx,
    )
    expect(p.parts.map((x) => [x.key, x.done, x.total])).toEqual([
      ['schedule', 1, 2],
      ['tasks', 1, 1],
      ['habits', 1, 2],
      ['health', 0, 1],
    ])
    expect(p).toMatchObject({ done: 3, total: 6 })
  })

  it('ignores habits not scheduled that weekday', () => {
    // 2026-12-05 is a Saturday (6)
    const p = dayProgress(D, [], [habit({ days: [1, 2, 3] })], new Map())
    expect(p.parts[2].total).toBe(0)
  })
})

describe('groupByCategory', () => {
  it('groups, puts open tasks first and sorts biggest group first', () => {
    const g = groupByCategory([
      task({ title: 'a', category: 'งาน', status: 'completed' }),
      task({ title: 'b', category: 'งาน' }),
      task({ title: 'c', category: '' }),
    ])
    expect(g.map((x) => [x.name, x.done, x.tasks.map((t) => t.title)])).toEqual([
      ['งาน', 1, ['b', 'a']],
      ['ทั่วไป', 0, ['c']],
    ])
  })
})
