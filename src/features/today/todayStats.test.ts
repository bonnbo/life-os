import { describe, expect, it } from 'vitest'
import { HabitSchema, TaskSchema, type Habit, type Task } from '@/domain/schemas'
import { SelfCareItemSchema, WorkoutSchema, type SelfCareItem } from '@/domain/life'
import { areaCards, dayProgress, groupByCategory, selfCareStats } from './todayStats'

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

describe('selfCareStats & areaCards', () => {
  const item = (p: Partial<SelfCareItem>) =>
    SelfCareItemSchema.parse({ id: Math.random().toString(36), createdAt: now, updatedAt: now, group: 'ผิวเช้า', name: 'x', ...p })
  const log = (itemId: string, date: string) => ({ id: itemId + date, createdAt: now, updatedAt: now, itemId, date })

  it('counts scheduled self-care steps per group', () => {
    const a = item({ order: 1 })
    const b = item({ order: 2 })
    const c = item({ group: 'ผม', order: 3, days: [1] }) // Monday only – D is Saturday
    const s = selfCareStats([a, b, c], [log(a.id, D), log(b.id, '2026-12-04')], D)
    expect(s).toEqual({ done: 1, total: 2, groups: [{ name: 'ผิวเช้า', done: 1, total: 2 }] })
  })

  it('builds work, fitness and self-care cards (max 3)', () => {
    const workout = WorkoutSchema.parse({ id: 'w', createdAt: now, updatedAt: now, date: D, type: 'วิ่ง', minutes: 15 })
    const cards = areaCards({
      tasks: [task({ date: D, category: 'งาน', status: 'completed' }), task({ date: D, category: 'งาน' }), task({ date: D, category: 'บ้าน' })],
      workouts: [workout],
      care: { done: 1, total: 4, groups: [{ name: 'ผิวเช้า', done: 1, total: 4 }] },
    })
    expect(cards.map((c) => [c.key, c.value])).toEqual([
      ['cat:งาน', 0.5],
      ['fitness', 0.5],
      ['selfcare', 0.25],
    ])
  })

  it('fills free slots with other task categories', () => {
    const cards = areaCards({ tasks: [task({ date: D, category: 'บ้าน' }), task({ date: D, category: 'งาน' })], workouts: [], care: { done: 0, total: 0, groups: [] } })
    expect(cards.map((c) => c.key)).toEqual(['cat:งาน', 'cat:บ้าน'])
  })
})
