/**
 * Central place that owns the create/edit dialogs, so any screen (Quick Add,
 * dashboard widgets, search, notifications…) can open them.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Goal, Habit, Note, Recurrence } from '@/domain/schemas'
import { RecurrenceFormModal } from '@/features/tasks/RecurrenceForm'
import { TaskFormModal, type TaskDraft } from '@/features/tasks/TaskForm'
import { HabitFormModal } from '@/features/habits/HabitForm'
import { GoalFormModal } from '@/features/goals/GoalForm'
import { NoteFormModal } from '@/features/notes/NoteForm'
import { HealthFormModal } from '@/features/health/HealthForm'
import { ExpenseFormModal, type ExpenseDraft } from '@/features/money/ExpenseForm'

type DialogState =
  | { kind: 'task'; initial?: TaskDraft }
  | { kind: 'habit'; initial?: Partial<Habit> }
  | { kind: 'goal'; initial?: Partial<Goal> }
  | { kind: 'note'; initial?: Partial<Note> }
  | { kind: 'health'; date?: string }
  | { kind: 'recurrence'; initial?: Partial<Recurrence> }
  | { kind: 'expense'; initial?: ExpenseDraft }
  | null

interface DialogApi {
  openTask: (initial?: TaskDraft) => void
  openHabit: (initial?: Partial<Habit>) => void
  openGoal: (initial?: Partial<Goal>) => void
  openNote: (initial?: Partial<Note>) => void
  openHealth: (date?: string) => void
  openRecurrence: (initial?: Partial<Recurrence>) => void
  openExpense: (initial?: ExpenseDraft) => void
}

const Ctx = createContext<DialogApi | null>(null)

export function DialogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DialogState>(null)
  const close = useCallback(() => setState(null), [])
  const api = useMemo<DialogApi>(
    () => ({
      openTask: (initial) => setState({ kind: 'task', initial }),
      openHabit: (initial) => setState({ kind: 'habit', initial }),
      openGoal: (initial) => setState({ kind: 'goal', initial }),
      openNote: (initial) => setState({ kind: 'note', initial }),
      openHealth: (date) => setState({ kind: 'health', date }),
      openRecurrence: (initial) => setState({ kind: 'recurrence', initial }),
      openExpense: (initial) => setState({ kind: 'expense', initial }),
    }),
    [],
  )
  return (
    <Ctx.Provider value={api}>
      {children}
      <TaskFormModal open={state?.kind === 'task'} onClose={close} initial={state?.kind === 'task' ? state.initial : undefined} />
      <HabitFormModal open={state?.kind === 'habit'} onClose={close} initial={state?.kind === 'habit' ? state.initial : undefined} />
      <GoalFormModal open={state?.kind === 'goal'} onClose={close} initial={state?.kind === 'goal' ? state.initial : undefined} />
      <NoteFormModal open={state?.kind === 'note'} onClose={close} initial={state?.kind === 'note' ? state.initial : undefined} />
      <RecurrenceFormModal open={state?.kind === 'recurrence'} onClose={close} initial={state?.kind === 'recurrence' ? state.initial : undefined} />
      <ExpenseFormModal open={state?.kind === 'expense'} onClose={close} initial={state?.kind === 'expense' ? state.initial : undefined} />
      <HealthFormModal open={state?.kind === 'health'} onClose={close} date={state?.kind === 'health' ? state.date : undefined} />
    </Ctx.Provider>
  )
}

export function useDialogs() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useDialogs outside DialogProvider')
  return c
}
