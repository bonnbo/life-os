import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { ArrowRight, CornerDownRight, Pencil } from 'lucide-react'
import { db } from '@/db/db'
import type { Priority, Task } from '@/domain/schemas'
import { PRIORITY_LABEL } from '@/domain/labels'
import { useApp } from '@/app/AppProvider'
import { useToast } from '@/components/feedback'
import { Button, CardSkeleton } from '@/components/ui/primitives'
import { Input } from '@/components/ui/form'
import { Chip, Panel, softCard, SoftBar, SoftHeader, STONE, Stepper, Tick } from '@/components/ui/soft'
import { useTaskActions } from '@/features/tasks/TaskItem'
import { WORK_CATEGORY } from '@/features/today/todayStats'
import { PRIORITY_RANK } from '@/lib/analytics'
import { addDays, formatDate, relativeDay, weekdayLong, type LocalDate } from '@/lib/date'
import { cn } from '@/lib/utils'
import { createTask, updateTask } from '@/services/tasks'

const PRIORITY_COLOR: Record<Priority, string> = { high: STONE[2], medium: STONE[1], low: STONE[3] }

const byTimeThenPriority = (a: Task, b: Task) =>
  Number(a.status === 'completed') - Number(b.status === 'completed') ||
  (a.startTime ?? '99').localeCompare(b.startTime ?? '99') ||
  PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]

export function WorkPage() {
  const { today } = useApp()
  const [date, setDate] = useState<LocalDate>(today)
  const [showAll, setShowAll] = useState(false)
  const toast = useToast()

  const tasks = useLiveQuery(() => db.tasks.where('category').equals(WORK_CATEGORY).toArray(), [])
  if (!tasks) return <CardSkeleton rows={6} />

  const agenda = tasks.filter((t) => t.date === date).sort(byTimeThenPriority)
  const carried = tasks.filter((t) => t.status !== 'completed' && t.date && t.date < date).sort((a, b) => a.date!.localeCompare(b.date!))
  const anytime = tasks.filter((t) => !t.date && t.status !== 'completed')
  const next7 = tasks.filter((t) => t.date && t.date > date && t.date <= addDays(date, 7) && t.status !== 'completed').sort((a, b) => (a.date! + (a.startTime ?? '')).localeCompare(b.date! + (b.startTime ?? '')))
  const done = agenda.filter((t) => t.status === 'completed').length

  const moveAll = () =>
    Promise.all(carried.map((t) => updateTask(t.id, { date, startTime: null, endTime: null })))
      .then(() => toast.success(`ย้าย ${carried.length} งานมา${relativeDay(date, today)}แล้ว`))
      .catch(toast.error)

  return (
    <div className="mx-auto max-w-6xl">
      <SoftHeader
        title="Work"
        subtitle={`${weekdayLong(date)} · ${formatDate(date, 'medium')}`}
        actions={<Stepper label={relativeDay(date, today)} onPrev={() => setDate(addDays(date, -1))} onNext={() => setDate(addDays(date, 1))} onReset={date !== today ? () => setDate(today) : undefined} />}
      />
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <section className={cn(softCard, 'p-5 sm:p-6')}>
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Agenda {relativeDay(date, today)}</h2>
              <p className="text-xs text-muted">
                เสร็จ {done} จาก {agenda.length}
              </p>
            </div>
            <span className="text-3xl font-semibold tabular-nums">{agenda.length ? Math.round((done / agenda.length) * 100) : 0}%</span>
          </div>
          <SoftBar value={agenda.length ? done / agenda.length : 0} color={STONE[2]} />
          <QuickAdd date={date} />
          <TaskRows list={agenda} empty="ยังไม่มีงานของวันนี้ — พิมพ์ด้านบนแล้วกด Enter" />
        </section>

        <div className="space-y-4">
          <Panel
            title="งานค้าง (Carried over)"
            count={`${carried.length}`}
            action={
              carried.length > 1 ? (
                <button onClick={moveAll} className="rounded-full bg-surface-2 px-3 py-1 text-xs hover:bg-surface-3">
                  ย้ายทั้งหมดมา{relativeDay(date, today)}
                </button>
              ) : undefined
            }
          >
            {carried.length === 0 ? (
              <p className="text-sm text-muted">ไม่มีงานค้าง เยี่ยมมาก 👏</p>
            ) : (
              <>
                <TaskRows list={showAll ? carried : carried.slice(-6)} showDate moveTo={date} today={today} />
                {carried.length > 6 && (
                  <button onClick={() => setShowAll((v) => !v)} className="mt-2 px-1 text-xs text-muted hover:text-fg">
                    {showAll ? 'แสดงน้อยลง' : `ดูทั้งหมด ${carried.length} งาน`}
                  </button>
                )}
              </>
            )}
          </Panel>
          <Panel title="7 วันข้างหน้า" count={`${next7.length}`} action={<Link to="/planner?view=week" className="rounded-full bg-surface-2 px-3 py-1 text-xs hover:bg-surface-3">สัปดาห์</Link>}>
            {next7.length === 0 ? <p className="text-sm text-muted">ยังไม่มีงานที่วางแผนไว้</p> : <TaskRows list={next7} showDate today={today} />}
          </Panel>
          {anytime.length > 0 && (
            <Panel title="เมื่อไหร่ก็ได้" count={`${anytime.length}`}>
              <TaskRows list={anytime} moveTo={date} today={today} />
            </Panel>
          )}
          <Link to="/planner" className="inline-flex items-center gap-1 px-2 text-xs text-muted hover:text-fg">
            ดูงานทุกหมวดใน Planner <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  )
}

function QuickAdd({ date }: { date: LocalDate }) {
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [time, setTime] = useState('')
  const [priority, setPriority] = useState<Priority>('medium')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    try {
      await createTask({ title, date, startTime: time || null, priority, category: WORK_CATEGORY })
      setTitle('')
      setTime('')
    } catch (err) {
      toast.error(err)
    }
  }

  return (
    <form onSubmit={submit} className="my-4 space-y-2 rounded-2xl bg-surface-2 p-3">
      <div className="flex gap-2">
        <Input placeholder="เพิ่มงาน เช่น เปิด PO วัตถุดิบ" value={title} onChange={(e) => setTitle(e.target.value)} className="bg-surface" />
        <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="!w-28 shrink-0 bg-surface" aria-label="เวลา" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {(['high', 'medium', 'low'] as const).map((p) => (
          <Chip key={p} active={priority === p} onClick={() => setPriority(p)} color={PRIORITY_COLOR[p]}>
            {PRIORITY_LABEL[p]}
          </Chip>
        ))}
        <Button type="submit" size="sm" variant="primary" className="ml-auto" disabled={!title.trim()}>
          เพิ่มงาน
        </Button>
      </div>
    </form>
  )
}

function TaskRows({ list, empty, showDate, moveTo, today }: { list: Task[]; empty?: string; showDate?: boolean; moveTo?: LocalDate; today?: LocalDate }) {
  const actions = useTaskActions()
  const toast = useToast()
  if (list.length === 0) return empty ? <p className="py-6 text-center text-sm text-muted">{empty}</p> : null
  return (
    <ul className="space-y-0.5">
      {list.map((t) => (
        <li key={t.id} className="group flex items-center gap-3 rounded-xl px-1 py-2 hover:bg-surface-2/60">
          <Tick done={t.status === 'completed'} onClick={() => actions.toggle(t)} label={t.title} />
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: PRIORITY_COLOR[t.priority] }} title={`ความสำคัญ${PRIORITY_LABEL[t.priority]}`} />
          <span className="min-w-0 flex-1">
            <span className={cn('block truncate text-sm', t.status === 'completed' && 'text-muted line-through')}>{t.title}</span>
            {(showDate || t.startTime) && (
              <span className="block text-xs text-muted">
                {showDate && t.date && relativeDay(t.date, today)}
                {showDate && t.date && t.startTime && ' · '}
                {t.startTime}
              </span>
            )}
          </span>
          {moveTo && (
            <button
              onClick={() => updateTask(t.id, { date: moveTo, startTime: null, endTime: null }).catch(toast.error)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs hover:bg-surface-3"
            >
              <CornerDownRight className="h-3 w-3" /> ย้ายมา
            </button>
          )}
          <button onClick={() => actions.edit(t)} className="text-muted opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={`แก้ไข ${t.title}`}>
            <Pencil className="h-3.5 w-3.5" />
          </button>
        </li>
      ))}
    </ul>
  )
}
