/**
 * IndexedDB database (via Dexie). Data lives only in the user's browser –
 * it survives refresh / closing the browser, and never leaves the device
 * unless the user exports it.
 *
 * Schema changes: add a new `this.version(n).stores({...})` block with an
 * `.upgrade()` migration. Never edit an existing version in place.
 */
import Dexie, { type EntityTable } from 'dexie'
import type {
  AIInsight,
  Goal,
  GoalLog,
  Habit,
  HabitLog,
  HealthLog,
  Milestone,
  Note,
  NotificationState,
  Settings,
  Task,
  WeeklyReview,
} from '@/domain/schemas'

export interface Snapshot {
  id: string
  createdAt: string
  date: string
  reason: 'auto' | 'manual' | 'before-import' | 'before-reset'
  sizeBytes: number
  data: string // JSON of ExportBundle
}

export class LifeDB extends Dexie {
  tasks!: EntityTable<Task, 'id'>
  habits!: EntityTable<Habit, 'id'>
  habitLogs!: EntityTable<HabitLog, 'id'>
  goals!: EntityTable<Goal, 'id'>
  milestones!: EntityTable<Milestone, 'id'>
  goalLogs!: EntityTable<GoalLog, 'id'>
  healthLogs!: EntityTable<HealthLog, 'id'>
  notes!: EntityTable<Note, 'id'>
  weeklyReviews!: EntityTable<WeeklyReview, 'id'>
  aiInsights!: EntityTable<AIInsight, 'id'>
  notificationState!: EntityTable<NotificationState, 'id'>
  settings!: EntityTable<Settings, 'id'>
  snapshots!: EntityTable<Snapshot, 'id'>

  constructor(name = 'personal-life-os') {
    super(name)
    this.version(1).stores({
      tasks: 'id, date, status, priority, category, goalId, completedAt, updatedAt',
      habits: 'id, archived, order',
      habitLogs: 'id, &[habitId+date], habitId, date',
      goals: 'id, horizon, status, deadline',
      milestones: 'id, goalId, dueDate',
      goalLogs: 'id, goalId, date',
      healthLogs: 'id, &date',
      notes: 'id, type, category, favorite, date, updatedAt, *tags',
      weeklyReviews: 'id, &weekStart',
      aiInsights: 'id, kind, createdAt',
      notificationState: 'id',
      settings: 'id',
      snapshots: 'id, createdAt',
    })
  }
}

export const db = new LifeDB()

/** Tables included in export / import (snapshots excluded on purpose). */
export const DATA_TABLES = [
  'tasks',
  'habits',
  'habitLogs',
  'goals',
  'milestones',
  'goalLogs',
  'healthLogs',
  'notes',
  'weeklyReviews',
  'aiInsights',
  'notificationState',
  'settings',
] as const
export type DataTable = (typeof DATA_TABLES)[number]
