import { describe, expect, it } from 'vitest'
import { GoalSchema, HabitSchema, TaskSchema, type Task } from '@/domain/schemas'
import { buildLifeContext, type LifeData } from './context'
import { ruleBasedProvider } from './providers/ruleBased'
import { deriveNotifications } from '@/features/notifications/notifications'
import { SettingsSchema } from '@/domain/schemas'

const meta = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const task = (p: Partial<Task>): Task => TaskSchema.parse({ id: Math.random().toString(36), title: 't', ...meta, ...p })

function data(p: Partial<LifeData> = {}): LifeData {
  return { tasks: [], habits: [], habitLogs: [], goals: [], milestones: [], healthLogs: [], ...p }
}

describe('rule-based AI provider', () => {
  it('prioritises overdue, high-priority, goal-linked tasks first', async () => {
    const tasks = [
      task({ id: 'low', title: 'low', priority: 'low', date: '2026-12-05' }),
      task({ id: 'over', title: 'overdue', priority: 'medium', date: '2026-11-28' }),
      task({ id: 'high', title: 'high today', priority: 'high', date: '2026-12-01' }),
    ]
    const ctx = buildLifeContext(data({ tasks }), { ref: '2026-12-01' })
    const ranked = await ruleBasedProvider.prioritizeTasks(ctx)
    expect(ranked.map((r) => r.taskId)).toEqual(['high', 'over', 'low'])
    expect(ranked[1].reasons.some((r) => r.includes('เลยกำหนด'))).toBe(true)
  })

  it('suggests non-overlapping time slots around fixed events', async () => {
    const tasks = [
      task({ id: 'meet', date: '2026-12-01', startTime: '09:00', endTime: '10:00' }),
      task({ id: 'a', date: '2026-12-01', priority: 'high' }),
      task({ id: 'b', date: '2026-12-01', priority: 'low' }),
    ]
    const ctx = { ...buildLifeContext(data({ tasks }), { ref: '2026-12-01' }), nowTime: '08:30' }
    const s = await ruleBasedProvider.suggestSchedule(ctx)
    expect(s).toHaveLength(2)
    expect(s[0]).toMatchObject({ taskId: 'a', startTime: '10:00', endTime: '11:00' })
    expect(s[1].startTime >= '11:10').toBe(true)
  })

  it('produces insights and a weekly summary from context', async () => {
    const goal = GoalSchema.parse({ id: 'g', title: 'เป้า', startDate: '2026-11-01', deadline: '2026-11-25', ...meta })
    const ctx = buildLifeContext(
      data({ tasks: [task({ date: '2026-11-20' })], goals: [goal], habits: [HabitSchema.parse({ id: 'h', name: 'อ่าน', startDate: '2026-11-01', ...meta })] }),
      { ref: '2026-12-01' },
    )
    const insights = await ruleBasedProvider.generateInsights(ctx)
    expect(insights[0].tone).toBe('warning')
    expect(insights.some((i) => i.title.includes('เลยกำหนด'))).toBe(true)
    const sum = await ruleBasedProvider.summarizeWeek(ctx)
    expect(sum.improvements.length).toBeGreaterThan(0)
  })
})

describe('notifications', () => {
  it('derives reminders and respects dismissed state', () => {
    const settings = SettingsSchema.parse({ id: 'app' })
    const base = {
      tasks: [task({ date: '2026-11-29', title: 'ค้าง' }), task({ date: '2026-12-01', startTime: '10:15', title: 'ประชุม' })],
      habits: [],
      habitLogs: [],
      goals: [],
      milestones: [],
      healthLogs: [],
      reviews: [],
      settings,
      today: '2026-12-01',
      nowTime: '10:00',
      hasData: true,
    }
    const list = deriveNotifications({ ...base, states: [] })
    const ids = list.map((n) => n.id.split(':')[0])
    expect(ids).toContain('tasks-overdue')
    expect(ids).toContain('task-soon')
    expect(ids).toContain('health-checkin')
    expect(ids).toContain('backup')
    const dismissed = deriveNotifications({ ...base, states: [{ id: list[0].id, readAt: null, dismissedAt: '2026-12-01T00:00:00Z' }] })
    expect(dismissed.find((n) => n.id === list[0].id)).toBeUndefined()
  })
})
