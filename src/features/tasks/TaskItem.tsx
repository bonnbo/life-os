import { Check, Clock, Copy, Pencil, Repeat, Target, Trash2 } from 'lucide-react'
import { SwipeRow } from '@/components/ui/SwipeRow'
import { useTaskSwipe } from './useTaskSwipe'
import type { Task, TaskStatus } from '@/domain/schemas'
import { PRIORITY_LABEL, STATUS_LABEL } from '@/domain/labels'
import { Badge, Button } from '@/components/ui/primitives'
import { useToast } from '@/components/feedback'
import { useDialogs } from '@/app/DialogProvider'
import { useApp } from '@/app/AppProvider'
import { db } from '@/db/db'
import { deleteTask, duplicateTask, setTaskStatus, toggleTaskDone, updateTask } from '@/services/tasks'
import { isOverdue } from '@/lib/analytics'
import { addDays, relativeDay } from '@/lib/date'
import { cn } from '@/lib/utils'
import { burstFrom, haptic } from '@/lib/celebrate'

export const PRIORITY_TONE = { high: 'danger', medium: 'warning', low: 'neutral' } as const

export function useTaskActions() {
  const toast = useToast()
  const dialogs = useDialogs()
  return {
    edit: (t: Task) => dialogs.openTask(t),
    async toggle(t: Task) {
      try {
        const next = await toggleTaskDone(t)
        if (next.status === 'completed') toast.success('เยี่ยม! ทำเสร็จแล้ว 🎉')
      } catch (e) {
        toast.error(e)
      }
    },
    async setStatus(t: Task, s: TaskStatus) {
      try {
        await setTaskStatus(t.id, s)
      } catch (e) {
        toast.error(e)
      }
    },
    async duplicate(t: Task) {
      try {
        await duplicateTask(t.id)
        toast.success('ทำสำเนางานแล้ว')
      } catch (e) {
        toast.error(e)
      }
    },
    /** delete right away – a 5 s "เลิกทำ" toast replaces the confirm dialog */
    async remove(t: Task) {
      try {
        await deleteTask(t.id)
        haptic(15)
        toast.success(`ลบ “${t.title.length > 24 ? `${t.title.slice(0, 24)}…` : t.title}” แล้ว`, {
          label: 'เลิกทำ',
          onClick: () => void db.tasks.put(t),
        })
      } catch (e) {
        toast.error(e)
      }
    },
    /** move to tomorrow (or one day later when it is already in the future) */
    async tomorrow(t: Task, today: string) {
      const base = t.date && t.date > today ? t.date : today
      const date = addDays(base, 1)
      try {
        await updateTask(t.id, { date })
        haptic()
        toast.success(`เลื่อนไป${relativeDay(date, today)}แล้ว`, { label: 'เลิกทำ', onClick: () => void updateTask(t.id, { date: t.date }) })
      } catch (e) {
        toast.error(e)
      }
    },
  }
}

export function TaskCheckbox({ task, onToggle }: { task: Task; onToggle: () => void }) {
  const done = task.status === 'completed'
  return (
    <button
      type="button"
      onClick={(e) => {
        if (!done) burstFrom(e.currentTarget)
        else haptic()
        onToggle()
      }}
      aria-label={done ? `ยกเลิกเสร็จ: ${task.title}` : `ทำเครื่องหมายเสร็จ: ${task.title}`}
      aria-pressed={done}
      className={cn(
        'grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 transition-all duration-200 active:scale-90',
        done ? 'border-success bg-success text-white' : task.status === 'in_progress' ? 'border-info' : 'border-border-strong hover:border-accent',
      )}
    >
      {done && <Check className="animate-tick h-3 w-3" strokeWidth={3} />}
      {!done && task.status === 'in_progress' && <span className="h-2 w-2 rounded-sm bg-info" />}
    </button>
  )
}

export function TaskItem({
  task,
  goalTitle,
  showDate = true,
  compact,
}: {
  task: Task
  goalTitle?: string
  showDate?: boolean
  compact?: boolean
}) {
  const { today } = useApp()
  const a = useTaskActions()
  const done = task.status === 'completed'
  const overdue = isOverdue(task, today)

  const swipe = useTaskSwipe(task)
  return (
    <SwipeRow start={swipe.start} end={swipe.end} className="rounded-xl">
    <div className={cn('group flex items-start gap-3 rounded-xl px-3 transition-colors hover:bg-surface-2', compact ? 'py-2' : 'py-2.5')}>
      <div className="pt-0.5">
        <TaskCheckbox task={task} onToggle={() => a.toggle(task)} />
      </div>
      <button type="button" onClick={() => a.edit(task)} className="min-w-0 flex-1 text-left">
        <p className={cn('text-sm leading-5 break-words', done ? 'text-muted line-through' : 'text-fg')}>{task.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
          {!done && <Badge tone={PRIORITY_TONE[task.priority]}>{PRIORITY_LABEL[task.priority]}</Badge>}
          {task.status === 'in_progress' && <Badge tone="info">{STATUS_LABEL.in_progress}</Badge>}
          {showDate && task.date && (
            <span className={cn(overdue && 'font-medium text-danger')}>
              {overdue ? 'เลยกำหนด · ' : ''}
              {relativeDay(task.date, today)}
            </span>
          )}
          {task.startTime && (
            <span className="inline-flex items-center gap-0.5">
              <Clock className="h-3 w-3" />
              {task.startTime}
              {task.endTime && `–${task.endTime}`}
            </span>
          )}
          {task.seriesId && (
            <span className="inline-flex items-center gap-0.5" title="งานประจำ">
              <Repeat className="h-3 w-3" />
              ประจำ
            </span>
          )}
          {task.category && <span>#{task.category}</span>}
          {goalTitle && (
            <span className="inline-flex items-center gap-0.5 text-accent">
              <Target className="h-3 w-3" />
              {goalTitle}
            </span>
          )}
        </div>
      </button>
      <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        {!compact && !done && task.status !== 'in_progress' && (
          <Button variant="ghost" size="icon-sm" onClick={() => a.setStatus(task, 'in_progress')} aria-label="เริ่มทำ" title="เริ่มทำ">
            <span className="text-[10px] font-bold">▶</span>
          </Button>
        )}
        {!compact && (
          <Button variant="ghost" size="icon-sm" onClick={() => a.duplicate(task)} aria-label="ทำสำเนา" title="ทำสำเนา">
            <Copy className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" onClick={() => a.edit(task)} aria-label="แก้ไข" title="แก้ไข">
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => a.remove(task)} aria-label="ลบ" title="ลบ" className="hover:text-danger">
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
    </SwipeRow>
  )
}
