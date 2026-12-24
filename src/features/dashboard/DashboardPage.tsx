import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BedDouble,
  Brain,
  CalendarClock,
  Check,
  Clock,
  EyeOff,
  HeartPulse,
  ListTodo,
  Plus,
  Repeat,
  Settings2,
  Sparkles,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react'
import { db } from '@/db/db'
import type { DashboardWidgetId, Settings } from '@/domain/schemas'
import { GOAL_HEALTH_LABEL } from '@/domain/labels'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ProgressBar, ProgressRing } from '@/components/ui/primitives'
import { Input } from '@/components/ui/form'
import { useToast } from '@/components/feedback'
import { axisProps, ChartTooltip, Legend, useChartColors } from '@/components/charts'
import { TaskCheckbox, TaskItem, useTaskActions } from '@/features/tasks/TaskItem'
import { HEALTH_TONE } from '@/features/goals/GoalsPage'
import { WIDGET_LABEL } from '@/features/settings/SettingsPage'
import { NOTE_ICON } from '@/features/notes/BrainPage'
import { MoneyWidget } from '@/features/money/MoneyWidget'
import { MoodCalendarWidget } from '@/features/mood/MoodCalendarWidget'
import { dailyHabitRates, goalPace, habitCount, isHabitDone, isHabitScheduled, isOverdue, logIndex, sortTasks, taskCompletion, isHealthCheckedIn } from '@/lib/analytics'
import { addDays, dayOfWeek, eachDay, formatDate, nowTime, relativeDay, timeToMinutes, weekdayShort } from '@/lib/date'
import { cn, pct, round } from '@/lib/utils'
import { createTask } from '@/services/tasks'
import { checkInHabit } from '@/services/habits'
import { createNote } from '@/services/notes'
import { updateSettings } from '@/services/settings'
import { buildLifeContext, getProvider, loadLifeData, type Insight } from '@/ai'

const SPAN: Record<DashboardWidgetId, string> = {
  overview: 'lg:col-span-3',
  mood: 'lg:col-span-1',
  tasks: 'lg:col-span-2',
  schedule: 'lg:col-span-1',
  habits: 'lg:col-span-1',
  goals: 'lg:col-span-1',
  health: 'lg:col-span-1',
  weekly: 'lg:col-span-2',
  insights: 'lg:col-span-1',
  notes: 'lg:col-span-2',
  money: 'lg:col-span-1',
}

function greeting(t: string) {
  const h = Number(t.slice(0, 2))
  if (h < 12) return 'สวัสดีตอนเช้า'
  if (h < 17) return 'สวัสดีตอนบ่าย'
  return 'สวัสดีตอนเย็น'
}

export function DashboardPage() {
  const { settings, today } = useApp()
  const [editing, setEditing] = useState(false)
  const toast = useToast()
  const visible = settings.dashboard.filter((w) => w.visible || editing)

  const save = (dashboard: Settings['dashboard']) => updateSettings({ dashboard }).catch(toast.error)
  const move = (id: DashboardWidgetId, dir: -1 | 1) => {
    const list = [...settings.dashboard]
    const i = list.findIndex((w) => w.id === id)
    // move past hidden widgets so the visible order actually changes
    let j = i + dir
    while (!editing && j >= 0 && j < list.length && !list[j].visible) j += dir
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    save(list)
  }

  const render: Record<DashboardWidgetId, () => ReactNode> = {
    overview: () => <OverviewWidget />,
    mood: () => <MoodCalendarWidget />,
    tasks: () => <TasksWidget />,
    schedule: () => <ScheduleWidget />,
    habits: () => <HabitsWidget />,
    goals: () => <GoalsWidget />,
    health: () => <HealthWidget />,
    weekly: () => <WeeklyWidget />,
    insights: () => <InsightsWidget />,
    notes: () => <NotesWidget />,
    money: () => <MoneyWidget />,
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{formatDate(today, 'long')}</p>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {greeting(nowTime())}
            {settings.userName ? `, ${settings.userName}` : ''} 👋
          </h1>
        </div>
        <Button variant={editing ? 'primary' : 'outline'} size="sm" onClick={() => setEditing((e) => !e)}>
          <Settings2 className="h-4 w-4" /> {editing ? 'เสร็จสิ้น' : 'ปรับแต่ง Dashboard'}
        </Button>
      </div>
      {editing && (
        <p className="mb-4 rounded-xl border border-dashed border-accent/50 bg-accent-soft/40 px-4 py-3 text-sm text-fg-2">
          โหมดปรับแต่ง: ซ่อน/แสดง และเลื่อนลำดับ widget ได้ — บันทึกอัตโนมัติ
        </p>
      )}
      {visible.length === 0 ? (
        <Card>
          <EmptyState title="ซ่อน widget ทั้งหมดอยู่" description="กด “ปรับแต่ง Dashboard” เพื่อเลือก widget ที่ต้องการแสดง" />
        </Card>
      ) : (
        <div className="grid grid-flow-row-dense grid-cols-1 gap-4 lg:grid-cols-3">
          {visible.map((w, i) => (
            <div key={w.id} className={cn(SPAN[w.id], 'min-w-0', editing && !w.visible && 'opacity-50')}>
              {editing && (
                <div className="mb-1.5 flex items-center justify-between rounded-lg bg-surface-2 px-2 py-1 text-xs">
                  <span className="font-medium">{WIDGET_LABEL[w.id]}</span>
                  <span className="flex gap-0.5">
                    <Button variant="ghost" size="icon-sm" onClick={() => move(w.id, -1)} disabled={i === 0} aria-label="เลื่อนขึ้น">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => move(w.id, 1)} disabled={i === visible.length - 1} aria-label="เลื่อนลง">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => save(settings.dashboard.map((x) => (x.id === w.id ? { ...x, visible: !x.visible } : x)))}>
                      <EyeOff className="h-3.5 w-3.5" /> {w.visible ? 'ซ่อน' : 'แสดง'}
                    </Button>
                  </span>
                </div>
              )}
              {render[w.id]()}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function SeeAll({ to, label = 'ดูทั้งหมด' }: { to: string; label?: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-fg">
      {label} <ArrowRight className="h-3 w-3" />
    </Link>
  )
}

/* ---------------- Overview ---------------- */

function OverviewWidget() {
  const { today } = useApp()
  const dialogs = useDialogs()
  const d = useLiveQuery(async () => {
    const [tasks, habits, logs, health, goals, milestones] = await Promise.all([
      db.tasks.toArray(),
      db.habits.filter((h) => !h.archived).toArray(),
      db.habitLogs.where('date').equals(today).toArray(),
      db.healthLogs.where('date').equals(today).first(),
      db.goals.where('status').equals('active').toArray(),
      db.milestones.toArray(),
    ])
    return { tasks, habits, logs, health, goals, milestones }
  }, [today])
  if (!d) return <Card><CardSkeleton rows={2} /></Card>
  const tc = taskCompletion(d.tasks, today, today)
  const overdue = d.tasks.filter((t) => isOverdue(t, today)).length
  const idx = logIndex(d.logs)
  const scheduled = d.habits.filter((h) => isHabitScheduled(h, today))
  const habitsDone = scheduled.filter((h) => isHabitDone(h, idx, today)).length
  const goalAvg = d.goals.length ? d.goals.reduce((s, g) => s + goalPace(g, d.milestones, today).progress, 0) / d.goals.length : null
  const dayScore = [tc.rate, scheduled.length ? habitsDone / scheduled.length : null, isHealthCheckedIn(d.health) ? 1 : 0].filter((x): x is number => x !== null)
  const score = dayScore.length ? dayScore.reduce((a, b) => a + b, 0) / dayScore.length : 0

  return (
    <Card className="p-5">
      <div className="grid items-center gap-5 md:grid-cols-[auto_1fr]">
        <div className="flex items-center gap-4">
          <ProgressRing value={score} size={88} stroke={8}>
            <div className="text-center">
              <div className="text-xl font-semibold tabular-nums">{Math.round(score * 100)}</div>
              <div className="text-[10px] text-muted">Day score</div>
            </div>
          </ProgressRing>
          <div className="md:hidden">
            <p className="text-sm font-medium">Today's Overview</p>
            <p className="text-xs text-muted">งาน · นิสัย · เช็กอินสุขภาพ</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <OverviewStat icon={<ListTodo className="h-4 w-4" />} label="งานวันนี้" value={`${tc.done}/${tc.total}`} sub={overdue ? <span className="text-danger">เลยกำหนด {overdue}</span> : tc.total ? `${pct(tc.rate ?? 0)} เสร็จ` : 'ยังไม่มีงาน'} to="/planner" />
          <OverviewStat icon={<Repeat className="h-4 w-4" />} label="นิสัยวันนี้" value={`${habitsDone}/${scheduled.length}`} sub={scheduled.length ? (habitsDone === scheduled.length ? 'ครบแล้ว 🎉' : `เหลือ ${scheduled.length - habitsDone}`) : 'ไม่มีนิสัยวันนี้'} to="/habits" />
          <OverviewStat
            icon={<Zap className="h-4 w-4" />}
            label="พลังงาน"
            value={d.health?.energy != null ? `${d.health.energy}/10` : '–'}
            sub={isHealthCheckedIn(d.health) ? `นอน ${d.health?.sleepHours ?? '–'} ชม.` : (
              <button className="text-accent hover:underline" onClick={() => dialogs.openHealth()}>
                เช็กอินเลย
              </button>
            )}
            to="/health"
          />
          <OverviewStat icon={<Target className="h-4 w-4" />} label="เป้าหมาย" value={d.goals.length} sub={goalAvg !== null ? `เฉลี่ย ${pct(goalAvg)}` : 'ยังไม่มีเป้าหมาย'} to="/goals" />
        </div>
      </div>
    </Card>
  )
}

function OverviewStat({ icon, label, value, sub, to }: { icon: ReactNode; label: string; value: ReactNode; sub: ReactNode; to: string }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <Link to={to} className="flex items-center gap-1.5 text-xs text-muted hover:text-fg">
        {icon}
        {label}
      </Link>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted">{sub}</div>
    </div>
  )
}

/* ---------------- Tasks ---------------- */

function TasksWidget() {
  const { today } = useApp()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const tasks = useLiveQuery(() => db.tasks.filter((t) => t.date === today || (t.status !== 'completed' && !!t.date && t.date < today)).toArray(), [today])
  const goals = useLiveQuery(() => db.goals.toArray(), [])
  const goalTitle = new Map(goals?.map((g) => [g.id, g.title]))
  const sorted = tasks ? sortTasks(tasks) : []
  const open = sorted.filter((t) => t.status !== 'completed')
  const done = sorted.filter((t) => t.status === 'completed')

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    try {
      await createTask({ title, date: today })
      setTitle('')
    } catch (err) {
      toast.error(err)
    }
  }

  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="งานที่ต้องทำวันนี้" subtitle={tasks ? `${done.length}/${sorted.length} เสร็จแล้ว` : ''} icon={<ListTodo className="h-4 w-4" />} action={<SeeAll to="/planner" />} />
      <form onSubmit={add} className="flex gap-2 px-5 pb-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="+ เพิ่มงานด่วนสำหรับวันนี้ แล้วกด Enter" aria-label="เพิ่มงานวันนี้" maxLength={200} />
        <Button type="submit" size="icon" variant="primary" disabled={!title.trim()} aria-label="เพิ่มงาน">
          <Plus className="h-4 w-4" />
        </Button>
      </form>
      <div className="flex-1 px-2 pb-3">
        {!tasks ? (
          <CardSkeleton rows={3} />
        ) : sorted.length === 0 ? (
          <EmptyState compact icon={<Check className="h-5 w-5" />} title="ไม่มีงานวันนี้" description="เพิ่มงานด้านบน หรือพักผ่อนให้เต็มที่" />
        ) : (
          <>
            {open.slice(0, 8).map((t) => (
              <TaskItem key={t.id} task={t} compact goalTitle={t.goalId ? goalTitle.get(t.goalId) : undefined} />
            ))}
            {open.length > 8 && <p className="px-3 py-1 text-xs text-muted">และอีก {open.length - 8} งาน…</p>}
            {done.length > 0 && (
              <details className="mt-1 px-1">
                <summary className="cursor-pointer px-2 py-1 text-xs text-muted select-none">เสร็จแล้ว ({done.length})</summary>
                {done.map((t) => (
                  <TaskItem key={t.id} task={t} compact showDate={false} />
                ))}
              </details>
            )}
          </>
        )}
      </div>
    </Card>
  )
}

/* ---------------- Schedule ---------------- */

function ScheduleWidget() {
  const { today, minute } = useApp()
  const dialogs = useDialogs()
  const a = useTaskActions()
  const tasks = useLiveQuery(() => db.tasks.where('date').equals(today).filter((t) => !!t.startTime).toArray(), [today])
  void minute
  const now = timeToMinutes(nowTime())
  const list = tasks?.sort((x, y) => x.startTime!.localeCompare(y.startTime!)) ?? []
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="ตารางเวลาวันนี้" icon={<CalendarClock className="h-4 w-4" />} action={<SeeAll to="/planner?view=day" label="มุมมองวัน" />} />
      <div className="flex-1 px-5 pb-4">
        {!tasks ? (
          <CardSkeleton rows={3} />
        ) : list.length === 0 ? (
          <EmptyState compact icon={<Clock className="h-5 w-5" />} title="ยังไม่มีนัดหมายที่กำหนดเวลา" action={<Button size="sm" onClick={() => dialogs.openTask({ date: today, startTime: '09:00', endTime: '10:00' })}>+ เพิ่มกิจกรรม</Button>} />
        ) : (
          <ol className="relative border-l border-border pl-4">
            {list.map((t) => {
              const s = timeToMinutes(t.startTime!)
              const e = t.endTime ? timeToMinutes(t.endTime) : s + 30
              const isNow = now >= s && now < e
              const past = now >= e
              return (
                <li key={t.id} className="relative pb-3 last:pb-0">
                  <span className={cn('absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full border-2 border-surface', isNow ? 'bg-accent ring-4 ring-accent/20' : past || t.status === 'completed' ? 'bg-border-strong' : 'bg-info')} />
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] text-muted tabular-nums">
                        {t.startTime}
                        {t.endTime && ` – ${t.endTime}`} {isNow && <Badge tone="accent">ตอนนี้</Badge>}
                      </div>
                      <button onClick={() => a.edit(t)} className={cn('text-left text-sm', t.status === 'completed' ? 'text-muted line-through' : 'text-fg')}>
                        {t.title}
                      </button>
                    </div>
                    <TaskCheckbox task={t} onToggle={() => a.toggle(t)} />
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </Card>
  )
}

/* ---------------- Habits ---------------- */

function HabitsWidget() {
  const { today } = useApp()
  const toast = useToast()
  const habits = useLiveQuery(() => db.habits.orderBy('order').filter((h) => !h.archived).toArray(), [])
  const logs = useLiveQuery(() => db.habitLogs.where('date').equals(today).toArray(), [today])
  const idx = useMemo(() => logIndex(logs ?? []), [logs])
  const todays = habits?.filter((h) => isHabitScheduled(h, today)) ?? []
  const done = todays.filter((h) => isHabitDone(h, idx, today)).length
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="Habit Completion" subtitle={todays.length ? `วันนี้ ${done}/${todays.length}` : ''} icon={<Repeat className="h-4 w-4" />} action={<SeeAll to="/habits" />} />
      {todays.length > 0 && (
        <div className="px-5 pb-2">
          <ProgressBar value={done / todays.length} tone={done === todays.length ? 'success' : 'accent'} label="ความคืบหน้านิสัยวันนี้" />
        </div>
      )}
      <div className="flex-1 px-3 pb-3">
        {!habits || !logs ? (
          <CardSkeleton rows={3} />
        ) : todays.length === 0 ? (
          <EmptyState compact icon={<Repeat className="h-5 w-5" />} title={habits.length ? 'ไม่มีนิสัยที่ต้องทำวันนี้' : 'ยังไม่มีนิสัย'} action={!habits.length && <SeeAll to="/habits" label="สร้างนิสัย" />} />
        ) : (
          <ul className="grid gap-1">
            {todays.map((h) => {
              const c = habitCount(idx, h.id, today)
              const ok = c >= h.target
              return (
                <li key={h.id}>
                  <button
                    onClick={() => checkInHabit(h, today).catch(toast.error)}
                    aria-pressed={ok}
                    className={cn('flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-2')}
                  >
                    <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg text-base', ok ? 'text-white' : 'bg-surface-2')} style={ok ? { background: h.color } : undefined}>
                      {ok ? <Check className="h-4 w-4" strokeWidth={3} /> : h.icon}
                    </span>
                    <span className={cn('flex-1 truncate text-sm', ok && 'text-muted line-through')}>{h.name}</span>
                    {h.target > 1 && (
                      <span className="text-xs text-muted tabular-nums">
                        {c}/{h.target}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Card>
  )
}

/* ---------------- Goals ---------------- */

function GoalsWidget() {
  const { today } = useApp()
  const goals = useLiveQuery(() => db.goals.where('status').equals('active').toArray(), [])
  const milestones = useLiveQuery(() => db.milestones.toArray(), [])
  const list = useMemo(
    () =>
      goals && milestones
        ? goals
            .map((g) => ({ g, p: goalPace(g, milestones, today) }))
            .sort((a, b) => (a.g.deadline ?? '9999').localeCompare(b.g.deadline ?? '9999'))
            .slice(0, 4)
        : null,
    [goals, milestones, today],
  )
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="เป้าหมายที่กำลังดำเนินการ" icon={<Target className="h-4 w-4" />} action={<SeeAll to="/goals" />} />
      <div className="flex-1 px-5 pb-4">
        {!list ? (
          <CardSkeleton rows={3} />
        ) : list.length === 0 ? (
          <EmptyState compact icon={<Target className="h-5 w-5" />} title="ยังไม่มีเป้าหมาย" action={<SeeAll to="/goals" label="ตั้งเป้าหมาย" />} />
        ) : (
          <ul className="grid gap-4">
            {list.map(({ g, p }) => (
              <li key={g.id}>
                <Link to={`/goals?id=${g.id}`} className="block">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{g.title}</span>
                    <span className="text-xs text-muted tabular-nums">{Math.round(p.progress * 100)}%</span>
                  </div>
                  <ProgressBar value={p.progress} className="mt-1.5" tone={HEALTH_TONE[p.health] === 'danger' ? 'danger' : HEALTH_TONE[p.health] === 'warning' ? 'warning' : 'accent'} label={g.title} />
                  <div className="mt-1 flex justify-between text-[11px] text-muted">
                    <span>{GOAL_HEALTH_LABEL[p.health]}</span>
                    {g.deadline && <span>{relativeDay(g.deadline, today)}</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  )
}

/* ---------------- Health ---------------- */

function HealthWidget() {
  const { today } = useApp()
  const dialogs = useDialogs()
  const logs = useLiveQuery(() => db.healthLogs.where('date').between(addDays(today, -6), today, true, true).toArray(), [today])
  const todayLog = logs?.find((l) => l.date === today && isHealthCheckedIn(l))
  const days = eachDay(addDays(today, -6), today)
  const byDate = new Map(logs?.map((l) => [l.date, l]))
  const maxSleep = 10
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="สุขภาพและพลังงาน" icon={<HeartPulse className="h-4 w-4" />} action={<SeeAll to="/health" />} />
      <div className="flex-1 px-5 pb-4">
        {!logs ? (
          <CardSkeleton rows={2} />
        ) : (
          <>
            {todayLog ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                {(
                  [
                    ['นอน', todayLog.sleepHours, 'ชม.', BedDouble],
                    ['พลังงาน', todayLog.energy, '/10', Zap],
                    ['สมาธิ', todayLog.focus, '/10', Brain],
                  ] as const
                ).map(([l, v, u, Icon]) => (
                  <div key={l} className="rounded-xl bg-surface-2 p-2">
                    <Icon className="mx-auto h-4 w-4 text-muted" />
                    <div className="mt-1 text-lg font-semibold tabular-nums">{v ?? '–'}</div>
                    <div className="text-[10px] text-muted">
                      {l} {v != null && u}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-4 text-center">
                <p className="text-sm">ยังไม่ได้เช็กอินวันนี้</p>
                <Button variant="primary" size="sm" className="mt-2" onClick={() => dialogs.openHealth()}>
                  เช็กอินสุขภาพ
                </Button>
              </div>
            )}
            <div className="mt-4">
              <div className="mb-1.5 flex justify-between text-[11px] text-muted">
                <span>การนอน 7 วัน</span>
                <span>เป้า 7 ชม.</span>
              </div>
              <div className="flex h-16 items-end gap-1.5" role="img" aria-label="กราฟชั่วโมงการนอน 7 วันล่าสุด">
                {days.map((d) => {
                  const s = byDate.get(d)?.sleepHours
                  return (
                    <div key={d} className="flex flex-1 flex-col items-center gap-1" title={`${formatDate(d)}: ${s ?? '–'} ชม.`}>
                      <div className="relative flex h-12 w-full items-end overflow-hidden rounded-[4px] bg-surface-2">
                        {s != null && <div className="w-full rounded-t-[4px]" style={{ height: `${Math.min(1, s / maxSleep) * 100}%`, background: s >= 7 ? 'var(--series-1)' : 'var(--series-2)' }} />}
                        <div className="absolute inset-x-0 border-t border-dashed border-muted/50" style={{ bottom: `${(7 / maxSleep) * 100}%` }} />
                      </div>
                      <span className="text-[9px] text-muted">{weekdayShort(dayOfWeek(d))}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </Card>
  )
}

/* ---------------- Weekly progress ---------------- */

function WeeklyWidget() {
  const { today } = useApp()
  const c = useChartColors()
  const d = useLiveQuery(async () => {
    const from = addDays(today, -6)
    const [tasks, habits, logs] = await Promise.all([
      db.tasks.where('date').between(from, today, true, true).toArray(),
      db.habits.filter((h) => !h.archived).toArray(),
      db.habitLogs.where('date').between(from, today, true, true).toArray(),
    ])
    return { tasks, habits, logs, from }
  }, [today])
  const data = useMemo(() => {
    if (!d) return []
    const hr = dailyHabitRates(d.habits, logIndex(d.logs), d.from, today)
    return eachDay(d.from, today).map((day, i) => {
      const tc = taskCompletion(d.tasks, day, day)
      return {
        date: day,
        tasks: tc.rate === null ? null : Math.round(tc.rate * 100),
        habits: hr[i].rate === null ? null : Math.round(hr[i].rate! * 100),
      }
    })
  }, [d, today])
  const wk = d ? taskCompletion(d.tasks, d.from, today) : null
  const habitAvg = data.filter((x) => x.habits !== null)
  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title="สรุปความคืบหน้า 7 วัน"
        subtitle={wk ? `งานสำเร็จ ${wk.done}/${wk.total}${habitAvg.length ? ` · นิสัยเฉลี่ย ${round(habitAvg.reduce((s, x) => s + x.habits!, 0) / habitAvg.length, 0)}%` : ''}` : ''}
        icon={<TrendingUp className="h-4 w-4" />}
        action={<Legend items={[{ label: 'งาน', color: c.s1 }, { label: 'นิสัย', color: c.s2 }]} />}
      />
      <div className="h-52 px-2 pb-4">
        {!d ? (
          <CardSkeleton rows={2} />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, left: -24, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="date" {...axisProps(c)} tickFormatter={(x: string) => `${weekdayShort(dayOfWeek(x))} ${Number(x.slice(8))}`} />
              <YAxis {...axisProps(c)} domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v: number) => `${v}%`} />
              <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip labelFormatter={(l) => formatDate(String(l), 'long')} formatter={(v) => (v == null ? 'ไม่มีรายการ' : `${v}%`)} />} />
              <Bar dataKey="tasks" name="งานสำเร็จ" fill={c.s1} radius={[4, 4, 0, 0]} maxBarSize={18} />
              <Bar dataKey="habits" name="นิสัยสำเร็จ" fill={c.s2} radius={[4, 4, 0, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  )
}

/* ---------------- Insights ---------------- */

function InsightsWidget() {
  const { today, minute } = useApp()
  // re-run whenever any relevant table changes
  const version = useLiveQuery(async () => {
    const counts = await Promise.all([db.tasks.count(), db.habitLogs.count(), db.healthLogs.count(), db.goals.count(), db.milestones.count()])
    const latest = await Promise.all([db.tasks.orderBy('updatedAt').last(), db.healthLogs.toCollection().last()])
    return counts.join('-') + (latest[0]?.updatedAt ?? '') + (latest[1]?.updatedAt ?? '')
  }, [])
  const [items, setItems] = useState<Insight[] | null>(null)
  useEffect(() => {
    if (version === undefined) return
    let alive = true
    loadLifeData()
      .then((data) => getProvider().generateInsights(buildLifeContext(data, { ref: today })))
      .then((r) => alive && setItems(r))
      .catch(() => alive && setItems([]))
    return () => {
      alive = false
    }
  }, [version, today, minute])
  const tone = { warning: 'border-l-warning', info: 'border-l-info', positive: 'border-l-success' }
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="AI Life Coach" subtitle={getProvider().name} icon={<Sparkles className="h-4 w-4 text-accent" />} />
      <div className="grid flex-1 content-start gap-2 px-4 pb-4">
        {!items ? (
          <CardSkeleton rows={2} />
        ) : (
          items.slice(0, 4).map((i) => (
            <div key={i.id} className={cn('rounded-lg border border-l-[3px] border-border bg-surface-2/50 p-3', tone[i.tone])}>
              <p className="text-sm font-medium">{i.title}</p>
              <p className="mt-0.5 text-xs text-muted">{i.body}</p>
              {i.action && (
                <Link to={i.action.to} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                  {i.action.label} <ArrowRight className="h-3 w-3" />
                </Link>
              )}
            </div>
          ))
        )}
      </div>
    </Card>
  )
}

/* ---------------- Notes ---------------- */

function NotesWidget() {
  const toast = useToast()
  const dialogs = useDialogs()
  const [text, setText] = useState('')
  const notes = useLiveQuery(async () => {
    const pinned = await db.notes.filter((n) => n.pinnedToDashboard).toArray()
    const recent = await db.notes.orderBy('updatedAt').reverse().limit(6).toArray()
    const seen = new Set<string>()
    return [...pinned, ...recent].filter((n) => (seen.has(n.id) ? false : (seen.add(n.id), true))).slice(0, 6)
  }, [])
  async function add(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    try {
      await createNote({ content: text.trim(), type: 'note' })
      setText('')
      toast.success('เก็บโน้ตแล้ว')
    } catch (err) {
      toast.error(err)
    }
  }
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="Quick Notes" icon={<Brain className="h-4 w-4" />} action={<SeeAll to="/brain" label="Second Brain" />} />
      <form onSubmit={add} className="flex gap-2 px-5 pb-3">
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="จดอะไรสั้นๆ แล้วกด Enter…" aria-label="Quick note" />
        <Button type="submit" size="icon" disabled={!text.trim()} aria-label="บันทึกโน้ต">
          <Plus className="h-4 w-4" />
        </Button>
      </form>
      <div className="grid flex-1 content-start gap-2 px-5 pb-4 sm:grid-cols-2">
        {!notes ? (
          <CardSkeleton rows={2} />
        ) : notes.length === 0 ? (
          <p className="text-xs text-muted sm:col-span-2">ยังไม่มีโน้ต</p>
        ) : (
          notes.map((n) => {
            const Icon = NOTE_ICON[n.type]
            return (
              <button key={n.id} onClick={() => dialogs.openNote(n)} className="rounded-xl border border-border bg-surface-2/40 p-3 text-left hover:border-border-strong">
                <div className="flex items-center gap-1.5 text-[11px] text-muted">
                  <Icon className="h-3 w-3" />
                  {n.pinnedToDashboard && '📌'}
                  {relativeDay(n.date)}
                </div>
                {n.title && <p className="mt-1 truncate text-sm font-medium">{n.title}</p>}
                <p className="mt-0.5 line-clamp-2 text-xs text-fg-2">{n.content}</p>
              </button>
            )
          })
        )}
      </div>
    </Card>
  )
}
