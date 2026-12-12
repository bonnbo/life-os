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
  Recurrence,
  NotificationState,
  Settings,
  Task,
  WeeklyReview,
} from '@/domain/schemas'
import type { GroceryItem, Meal, Page, SelfCareItem, SelfCareLog, Workout } from '@/domain/life'
import type { Expense, ExpenseCategory, Income, RecurringExpense } from '@/domain/money'

export interface Snapshot {
  id: string
  createdAt: string
  date: string
  reason: 'auto' | 'manual' | 'before-import' | 'before-reset'
  sizeBytes: number
  data: string // JSON of ExportBundle
}

/** Device notifications already shown (dedupe; not exported). */
/** A row deleted on this device – synced so other devices delete it too. */
export interface Tombstone {
  id: string // `${table}:${rowId}`
  table: string
  rowId: string
  deletedAt: string
}

export interface ReminderLog {
  id: string
  sentAt: string
}

export class LifeDB extends Dexie {
  tasks!: EntityTable<Task, 'id'>
  recurrences!: EntityTable<Recurrence, 'id'>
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
  reminderLog!: EntityTable<ReminderLog, 'id'>
  expenses!: EntityTable<Expense, 'id'>
  expenseCategories!: EntityTable<ExpenseCategory, 'id'>
  incomes!: EntityTable<Income, 'id'>
  recurringExpenses!: EntityTable<RecurringExpense, 'id'>
  selfCareItems!: EntityTable<SelfCareItem, 'id'>
  selfCareLogs!: EntityTable<SelfCareLog, 'id'>
  workouts!: EntityTable<Workout, 'id'>
  groceryItems!: EntityTable<GroceryItem, 'id'>
  meals!: EntityTable<Meal, 'id'>
  pages!: EntityTable<Page, 'id'>
  tombstones!: EntityTable<Tombstone, 'id'>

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
    // v2: recurring tasks + device reminder log
    this.version(2)
      .stores({
        tasks: 'id, date, status, priority, category, goalId, completedAt, updatedAt, seriesId',
        recurrences: 'id, active',
        reminderLog: 'id, sentAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('tasks')
          .toCollection()
          .modify((t: Record<string, unknown>) => {
            if (t.seriesId === undefined) t.seriesId = null
            if (t.seriesDate === undefined) t.seriesDate = null
          })
      })
    // v3: money module (slipRef unique – rows without a slip are simply not indexed)
    this.version(3).stores({
      expenses: 'id, paidAt, categoryId, &slipRef, recurringId',
      expenseCategories: 'id, order',
      incomes: 'id, &month',
      recurringExpenses: 'id, active',
    })
    // v4: self-care routines, workouts, groceries & meal plan
    this.version(4).stores({
      selfCareItems: 'id, group, order, archived',
      selfCareLogs: 'id, &[itemId+date], itemId, date',
      workouts: 'id, date',
      groceryItems: 'id, done',
      meals: 'id, &[date+slot], date',
    })
    // v5: notebook pages
    this.version(5).stores({ pages: 'id, updatedAt, pinned' })
    // v6: deletions log for Google Drive sync
    this.version(6).stores({ tombstones: 'id, deletedAt' })
  }
}

export const db = new LifeDB()

/** Tables included in export / import (snapshots excluded on purpose). */
export const DATA_TABLES = [
  'tasks',
  'recurrences',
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
  'expenseCategories',
  'expenses',
  'incomes',
  'recurringExpenses',
  'selfCareItems',
  'selfCareLogs',
  'workouts',
  'groceryItems',
  'meals',
  'pages',
] as const
export type DataTable = (typeof DATA_TABLES)[number]
