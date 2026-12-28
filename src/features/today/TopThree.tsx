/** "3 เรื่องสำคัญวันนี้" – if only three things get done today, make it these. */
import { useRef, useState } from 'react'
import { Check, ListPlus, X } from 'lucide-react'
import type { Task } from '@/domain/schemas'
import { useToast } from '@/components/feedback'
import { softCard } from '@/components/ui/soft'
import { burstFrom, celebrate, haptic } from '@/lib/celebrate'
import type { LocalDate } from '@/lib/date'
import { cn } from '@/lib/utils'
import { createTask, toggleTaskDone, updateTask } from '@/services/tasks'

const SLOT_COLORS = ['#ef8a3c', '#e0a92e', '#7fae86']

export function TopThree({ tasks, date, isToday }: { tasks: Task[]; date: LocalDate; isToday: boolean }) {
  const toast = useToast()
  const top = tasks.filter((t) => t.top).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, 3)
  const others = tasks.filter((t) => !t.top && t.status !== 'completed')
  const done = top.filter((t) => t.status === 'completed').length

  const toggle = async (t: Task, el: Element) => {
    try {
      const finishing = t.status !== 'completed'
      await toggleTaskDone(t)
      haptic()
      if (finishing) {
        burstFrom(el)
        if (top.length === 3 && done === 2) {
          celebrate()
          toast.success('ครบ 3 เรื่องสำคัญแล้ว! วันนี้คุ้มมาก 🏆')
        }
      }
    } catch (e) {
      toast.error(e)
    }
  }
  const unpin = (t: Task) => updateTask(t.id, { top: false }).catch(toast.error)

  return (
    <section className={cn(softCard, 'p-5')}>
      <header className="mb-1 flex items-center gap-2">
        <h2 className="flex-1 font-semibold">{isToday ? '3 เรื่องสำคัญวันนี้' : '3 เรื่องสำคัญของวัน'} 🎯</h2>
        <span className="text-xs text-muted tabular-nums">
          {done}/{Math.max(top.length, 3)}
        </span>
      </header>
      <p className="mb-3 text-xs text-muted">ถ้าทำได้แค่ 3 อย่าง ให้เป็น 3 อย่างนี้</p>
      <ol className="space-y-2">
        {top.map((t, i) => {
          const fin = t.status === 'completed'
          return (
            <li key={t.id} className="group relative">
              <div
                className={cn('flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-all duration-300', fin ? 'text-white' : 'bg-surface-2/80')}
                style={fin ? { background: `linear-gradient(120deg, ${SLOT_COLORS[i]}, ${SLOT_COLORS[i]}cc)` } : undefined}
              >
                <button
                  onClick={(e) => toggle(t, e.currentTarget)}
                  className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold transition-all active:scale-90', fin ? 'animate-tick bg-white/90' : 'text-white')}
                  style={fin ? { color: SLOT_COLORS[i] } : { background: SLOT_COLORS[i] }}
                  aria-label={fin ? `ยกเลิกเสร็จ ${t.title}` : `ทำเสร็จ ${t.title}`}
                >
                  {fin ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
                </button>
                <span className={cn('min-w-0 flex-1 truncate text-sm font-medium', fin && 'line-through decoration-2 opacity-90')}>{t.title}</span>
                <button onClick={() => unpin(t)} className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full opacity-60 hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-70', fin ? 'hover:bg-white/20' : 'hover:bg-surface-3')} aria-label={`เอา ${t.title} ออกจาก 3 เรื่องสำคัญ`}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          )
        })}
        {Array.from({ length: Math.max(0, 3 - top.length) }, (_, k) => (
          <EmptySlot key={`${date}-${top.length + k}`} n={top.length + k + 1} color={SLOT_COLORS[top.length + k]} date={date} others={others} first={k === 0} />
        ))}
      </ol>
    </section>
  )
}

function EmptySlot({ n, color, date, others, first }: { n: number; color: string; date: LocalDate; others: Task[]; first: boolean }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [picking, setPicking] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  if (!first)
    return (
      <li className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-border/80 px-3 py-2.5 opacity-60">
        <span className="grid h-7 w-7 place-items-center rounded-full text-xs font-bold text-white opacity-50" style={{ background: color }}>
          {n}
        </span>
        <span className="text-sm text-muted">ว่างอยู่</span>
      </li>
    )
  const add = async () => {
    const title = text.trim()
    if (!title) return
    try {
      await createTask({ title, date, top: true })
      setText('')
      haptic()
      requestAnimationFrame(() => ref.current?.focus())
    } catch (e) {
      toast.error(e)
    }
  }
  const pin = (t: Task) => {
    setPicking(false)
    updateTask(t.id, { top: true }).catch(toast.error)
  }
  return (
    <li className="relative">
      <div className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-border-strong/70 bg-surface px-3 py-1.5 focus-within:border-fg/40">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: color }}>
          {n}
        </span>
        <input
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          enterKeyHint="done"
          placeholder={n === 1 ? 'เรื่องที่สำคัญที่สุดวันนี้คือ…' : 'อีกเรื่องที่ต้องเสร็จ…'}
          aria-label={`เรื่องสำคัญข้อ ${n}`}
          className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
        />
        {text.trim() ? (
          <button onClick={add} className="h-8 shrink-0 rounded-full bg-fg px-3 text-xs font-semibold text-bg">
            เพิ่ม
          </button>
        ) : (
          others.length > 0 && (
            <button onClick={() => setPicking((v) => !v)} className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-surface-2 px-2.5 text-xs text-fg-2 hover:bg-surface-3" aria-expanded={picking}>
              <ListPlus className="h-3.5 w-3.5" /> เลือกจากงาน
            </button>
          )
        )}
      </div>
      {picking && (
        <ul className="animate-pop-in absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-auto rounded-2xl bg-surface p-1 shadow-pop ring-1 ring-border">
          {others.map((t) => (
            <li key={t.id}>
              <button onClick={() => pin(t)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-surface-2">
                <span className="w-11 shrink-0 text-xs text-muted tabular-nums">{t.startTime ?? '—'}</span>
                <span className="truncate">{t.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
