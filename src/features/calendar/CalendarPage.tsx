import { useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { Dumbbell, Flag, Plus } from 'lucide-react'
import { db } from '@/db/db'
import type { Task } from '@/domain/schemas'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { CardSkeleton } from '@/components/ui/primitives'
import { Panel, pill, softCard, STONE, Stepper } from '@/components/ui/soft'
import { addDays, addMonths, dayOfWeek, daysInMonth, eachDay, formatDate, formatMonth, startOfMonth, startOfWeek, weekdayShort, type LocalDate } from '@/lib/date'
import { cn } from '@/lib/utils'

const PRIORITY_COLOR = { high: STONE[2], medium: STONE[1], low: STONE[3] } as const

export function CalendarPage() {
  const { today, settings } = useApp()
  const dialogs = useDialogs()
  const [month, setMonth] = useState(startOfMonth(today))
  const gridStart = startOfWeek(month, settings.weekStartsOn)
  const lead = (dayOfWeek(month) - settings.weekStartsOn + 7) % 7
  const weeks = Math.ceil((daysInMonth(month) + lead) / 7)
  const days = eachDay(gridStart, addDays(gridStart, weeks * 7 - 1))
  const from = days[0]
  const to = days[days.length - 1]

  const data = useLiveQuery(async () => {
    const [tasks, workouts, goals] = await Promise.all([
      db.tasks.where('date').between(from, to, true, true).toArray(),
      db.workouts.where('date').between(from, to, true, true).toArray(),
      db.goals.where('deadline').between(from, to, true, true).toArray(),
    ])
    return { tasks, workouts, goals: goals.filter((g) => g.status === 'active') }
  }, [from, to])

  if (!data) return <CardSkeleton rows={8} />

  const tasksOn = (d: LocalDate) =>
    data.tasks
      .filter((t) => t.date === d)
      .sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed') || (a.startTime ?? '99').localeCompare(b.startTime ?? '99'))
  const monthKey = month.slice(0, 7)
  const highlights = [
    ...data.goals.filter((g) => g.deadline?.startsWith(monthKey)).map((g) => ({ id: g.id, date: g.deadline!, text: `ครบกำหนดเป้าหมาย: ${g.title}`, kind: 'goal' as const })),
    ...data.tasks
      .filter((t) => t.date?.startsWith(monthKey) && t.priority === 'high' && !t.seriesId)
      .map((t) => ({ id: t.id, date: t.date!, text: t.title, kind: 'task' as const, task: t })),
  ].sort((a, b) => a.date.localeCompare(b.date))

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Stepper
          label={<span className="text-2xl font-semibold tracking-tight sm:text-3xl">{formatMonth(month)}</span>}
          onPrev={() => setMonth(addMonths(month, -1))}
          onNext={() => setMonth(addMonths(month, 1))}
          onReset={month !== startOfMonth(today) ? () => setMonth(startOfMonth(today)) : undefined}
          resetLabel="เดือนนี้"
        />
        <button onClick={() => dialogs.openTask({ date: today })} className="ml-auto grid h-9 w-9 place-items-center rounded-full bg-fg text-bg" aria-label="เพิ่มงาน">
          <Plus className="h-4 w-4" />
        </button>
      </div>

      <section className={cn(softCard, 'p-2 sm:p-4')}>
        <div className="grid grid-cols-7 gap-1 pb-2 text-center text-xs text-muted sm:gap-2">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i}>{weekdayShort((i + settings.weekStartsOn) % 7)}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {days.map((d) => {
            const inMonth = d.slice(0, 7) === monthKey
            const list = tasksOn(d)
            const moved = data.workouts.some((w) => w.date === d)
            const goal = data.goals.find((g) => g.deadline === d)
            return (
              <div
                key={d}
                role="button"
                tabIndex={0}
                onClick={() => dialogs.openTask({ date: d })}
                onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && dialogs.openTask({ date: d })}
                aria-label={`${formatDate(d, 'long')} – ${list.length} งาน (กดเพื่อเพิ่มงาน)`}
                className={cn(
                  'group flex min-h-[64px] cursor-pointer flex-col rounded-xl bg-surface-2/70 p-1.5 text-left transition-colors hover:bg-surface-3/70 sm:min-h-[104px] sm:rounded-2xl sm:p-2',
                  !inMonth && 'opacity-45',
                )}
              >
                <div className="flex items-center gap-1">
                  <span className={cn('grid h-6 min-w-6 place-items-center rounded-full text-xs font-semibold tabular-nums', d === today && 'bg-fg text-bg')}>{Number(d.slice(8))}</span>
                  {moved && <Dumbbell className="h-3 w-3 text-[#7fae86]" aria-label="ออกกำลังกาย" />}
                  {goal && <Flag className="h-3 w-3 text-[#ef8a3c]" aria-label={`เป้าหมาย: ${goal.title}`} />}
                  <Plus className="ml-auto h-3.5 w-3.5 text-muted opacity-0 group-hover:opacity-100" />
                </div>
                {/* phones: dots only */}
                <div className="mt-1 flex flex-wrap gap-0.5 sm:hidden">
                  {list.slice(0, 4).map((t) => (
                    <span key={t.id} className="h-1.5 w-1.5 rounded-full" style={{ background: t.status === 'completed' ? 'var(--border-strong)' : PRIORITY_COLOR[t.priority] }} />
                  ))}
                </div>
                <div className="mt-1 hidden space-y-1 sm:block">
                  {list.slice(0, 3).map((t) => (
                    <Chip key={t.id} task={t} onOpen={() => dialogs.openTask(t)} />
                  ))}
                  {list.length > 3 && <span className="block px-1 text-[11px] text-muted">+{list.length - 3} งาน</span>}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <Panel title="ไฮไลต์เดือนนี้" count={`${highlights.length}`}>
          {highlights.length === 0 ? (
            <p className="text-sm text-muted">ยังไม่มีงานสำคัญหรือเป้าหมายที่ครบกำหนดเดือนนี้</p>
          ) : (
            <ul className="space-y-1.5">
              {highlights.map((h) => (
                <li key={h.id} className="flex items-center gap-3 text-sm">
                  <span className="w-14 shrink-0 text-xs text-muted">{formatDate(h.date, 'short')}</span>
                  {h.kind === 'goal' ? <Flag className="h-3.5 w-3.5 shrink-0 text-[#ef8a3c]" /> : <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: STONE[2] }} />}
                  {h.kind === 'task' ? (
                    <button className={cn('truncate text-left hover:underline', h.task.status === 'completed' && 'text-muted line-through')} onClick={() => dialogs.openTask(h.task)}>
                      {h.text}
                    </button>
                  ) : (
                    <Link to="/goals" className="truncate hover:underline">
                      {h.text}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="สรุปเดือน">
          <MonthStats tasks={data.tasks.filter((t) => t.date?.startsWith(monthKey))} workoutDays={new Set(data.workouts.filter((w) => w.date.startsWith(monthKey)).map((w) => w.date)).size} />
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: STONE[2] }} /> สำคัญมาก</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: STONE[1] }} /> ปานกลาง</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: STONE[3] }} /> น้อย</span>
            <span className="inline-flex items-center gap-1"><Dumbbell className="h-3 w-3 text-[#7fae86]" /> ออกกำลัง</span>
            <span className="inline-flex items-center gap-1"><Flag className="h-3 w-3 text-[#ef8a3c]" /> ครบกำหนดเป้าหมาย</span>
          </div>
          <Link to="/planner?view=month" className={cn(pill, 'mt-4')}>
            เปิดใน Planner
          </Link>
        </Panel>
      </div>
    </div>
  )
}

function Chip({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const done = task.status === 'completed'
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onOpen()
      }}
      className={cn('flex w-full items-center gap-1 truncate rounded-lg bg-surface px-1.5 py-0.5 text-left text-[11px] shadow-card hover:ring-1 hover:ring-border-strong', done && 'text-muted line-through')}
      title={task.title}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: done ? 'var(--border-strong)' : PRIORITY_COLOR[task.priority] }} />
      {task.startTime && <span className="shrink-0 text-muted tabular-nums">{task.startTime}</span>}
      <span className="truncate">{task.title}</span>
    </button>
  )
}

function MonthStats({ tasks, workoutDays }: { tasks: Task[]; workoutDays: number }) {
  const done = tasks.filter((t) => t.status === 'completed').length
  return (
    <dl className="grid grid-cols-3 gap-2 text-center">
      {[
        ['งานทั้งหมด', tasks.length],
        ['เสร็จแล้ว', `${tasks.length ? Math.round((done / tasks.length) * 100) : 0}%`],
        ['วันออกกำลัง', workoutDays],
      ].map(([k, v]) => (
        <div key={k} className="rounded-2xl bg-surface-2 py-3">
          <dd className="text-xl font-semibold tabular-nums">{v}</dd>
          <dt className="text-[11px] text-muted">{k}</dt>
        </div>
      ))}
    </dl>
  )
}
