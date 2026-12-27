import { CalendarClock, Check, RotateCcw, Trash2 } from 'lucide-react'
import type { Task } from '@/domain/schemas'
import { useApp } from '@/app/AppProvider'
import type { SwipeAction } from '@/components/ui/SwipeRow'
import { useTaskActions } from './TaskItem'

/** Swipe right = done / undone · left = tomorrow · long left = delete */
export function useTaskSwipe(task: Task) {
  const { today } = useApp()
  const a = useTaskActions()
  const done = task.status === 'completed'
  const start: SwipeAction = done
    ? { label: 'ยังไม่เสร็จ', icon: <RotateCcw className="h-4 w-4" />, color: 'var(--muted)', run: () => void a.toggle(task) }
    : { label: 'เสร็จแล้ว', icon: <Check className="h-4 w-4" />, color: '#4f8a5b', run: () => void a.toggle(task) }
  const end: SwipeAction[] = [
    ...(done ? [] : [{ label: 'พรุ่งนี้', icon: <CalendarClock className="h-4 w-4" />, color: '#3b72a8', run: () => void a.tomorrow(task, today) }]),
    { label: 'ลบ', icon: <Trash2 className="h-4 w-4" />, color: '#c4484c', run: () => void a.remove(task), dismiss: true },
  ]
  return { start, end }
}
