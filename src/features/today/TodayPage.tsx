import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, Check, ChevronLeft, ChevronRight, Droplet, Plus } from 'lucide-react'
import { db } from '@/db/db'
import type { Habit, HealthLog, Task } from '@/domain/schemas'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { useToast } from '@/components/feedback'
import { CardSkeleton } from '@/components/ui/primitives'
import { useTaskActions } from '@/features/tasks/TaskItem'
import { habitCount, isHabitDone, isHabitScheduled, logIndex } from '@/lib/analytics'
import { addDays, eachDay, formatDate, startOfWeek, weekdayLong, type LocalDate } from '@/lib/date'
import { cn } from '@/lib/utils'
import { checkInHabit } from '@/services/habits'
import { dayProgress, groupByCategory, type DayProgress } from './todayStats'

/* Warm "stone" palette used by the hero, the bars and the legend. */
const STONE = ['#7fae86', '#e89aa0', '#ef8a3c', '#d8cbb8'] as const

const card = 'rounded-[28px] bg-surface shadow-card ring-1 ring-border/60'

export function TodayPage() {
  const { today, settings } = useApp()
  const [selected, setSelected] = useState<LocalDate>(today)
  const weekStart = startOfWeek(selected, settings.weekStartsOn)
  const weekDays = eachDay(weekStart, addDays(weekStart, 6))

  const data = useLiveQuery(async () => {
    const [tasks, habits, logs, health] = await Promise.all([
      db.tasks.where('date').between(weekStart, addDays(weekStart, 13), true, true).toArray(),
      db.habits.orderBy('order').filter((h) => !h.archived).toArray(),
      db.habitLogs.where('date').between(weekStart, addDays(weekStart, 6), true, true).toArray(),
      db.healthLogs.where('date').between(weekStart, addDays(weekStart, 6), true, true).toArray(),
    ])
    const undated = await db.tasks.filter((t) => !t.date && t.status !== 'completed').toArray()
    return { tasks, habits, logs, health, undated }
  }, [weekStart])

  const idx = useMemo(() => logIndex(data?.logs ?? []), [data?.logs])

  if (!data) return <CardSkeleton rows={8} />

  const progressOf = (d: LocalDate) =>
    dayProgress(
      d,
      data.tasks.filter((t) => t.date === d),
      data.habits,
      idx,
      data.health.find((h) => h.date === d),
    )
  const p = progressOf(selected)
  const dayTasks = data.tasks.filter((t) => t.date === selected)

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Hero date={selected} today={today} progress={p} />
      <WeekStrip days={weekDays} selected={selected} today={today} onSelect={setSelected} progressOf={progressOf} />
      <CategoryCards tasks={dayTasks} date={selected} />
      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr_0.9fr]">
        <Schedule tasks={dayTasks} date={selected} />
        <Trackers habits={data.habits} idx={idx} date={selected} />
        <div className="space-y-4">
          <ComingUp tasks={data.tasks} from={selected} />
          <Reminders tasks={data.undated} />
          <HealthMini log={data.health.find((h) => h.date === selected)} date={selected} />
        </div>
      </div>
    </div>
  )
}

/* ---------------- Hero ---------------- */

function Hero({ date, today, progress }: { date: LocalDate; today: LocalDate; progress: DayProgress }) {
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0
  const weekday = weekdayLong(date)
  return (
    <section className={cn(card, 'grid items-center gap-6 p-6 sm:p-8 md:grid-cols-[1fr_auto_minmax(220px,300px)]')}>
      <div>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{weekday}</h1>
        <p className="mt-2 text-sm text-muted">
          {formatDate(date, 'medium')} · {date === today ? 'วันนี้' : date < today ? 'ย้อนดู' : 'วางแผนล่วงหน้า'}
        </p>
      </div>
      <Stones parts={progress.parts} />
      <div>
        <div className="text-5xl font-semibold tracking-tight tabular-nums">{pct}%</div>
        <p className="mt-1 text-xs text-muted">
          เสร็จ {progress.done} จาก {progress.total} · เหลือ {progress.total - progress.done}
        </p>
        <ul className="mt-4 space-y-1.5 text-sm">
          {progress.parts.map((part, i) => (
            <li key={part.key} className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full" style={{ background: STONE[i] }} />
              <span className="flex-1 text-fg-2">{part.label}</span>
              <span className="text-xs text-muted tabular-nums">
                {part.done}/{part.total}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** Stacked pebbles – each stone fills left-to-right with that area's completion. */
function Stones({ parts }: { parts: DayProgress['parts'] }) {
  const sizes = [
    { w: 120, h: 34 },
    { w: 100, h: 30 },
    { w: 84, h: 28 },
    { w: 66, h: 24 },
  ]
  const W = 140
  const tops = sizes.reduce<number[]>((acc, s, i) => [...acc, (i ? acc[i - 1] : 150) - (s.h - 3)], [])
  return (
    <svg viewBox={`0 0 ${W} 160`} className="mx-auto h-28 w-24 sm:h-40 sm:w-36" aria-hidden>
      <ellipse cx={W / 2} cy={154} rx={62} ry={5} fill="currentColor" className="text-fg/10" />
      {parts.map((part, i) => {
        const { w, h } = sizes[i]
        const y = tops[i]
        const x = (W - w) / 2
        const ratio = part.total ? part.done / part.total : 0
        const id = `stone-${i}`
        return (
          <g key={part.key}>
            <defs>
              <clipPath id={id}>
                <rect x={x} y={y} width={w} height={h} rx={h / 2} />
              </clipPath>
            </defs>
            <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={STONE[i]} opacity={0.28} />
            <rect clipPath={`url(#${id})`} x={x} y={y} width={w * ratio} height={h} fill={STONE[i]} style={{ transition: 'width .6s ease' }} />
            <rect x={x + 10} y={y + 5} width={w * 0.35} height={4} rx={2} fill="#fff" opacity={0.35} />
          </g>
        )
      })}
    </svg>
  )
}

/* ---------------- Week strip ---------------- */

function Ring({ value, active, children }: { value: number; active: boolean; children: React.ReactNode }) {
  const size = 34
  const r = 14
  const c = 2 * Math.PI * r
  return (
    <span className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={17} cy={17} r={r} fill="none" strokeWidth={2.5} stroke={active ? 'rgb(255 255 255 / .25)' : 'var(--surface-3)'} />
        <circle
          cx={17}
          cy={17}
          r={r}
          fill="none"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value)}
          stroke={active ? '#fff' : 'var(--fg)'}
        />
      </svg>
      <span className="absolute text-xs font-semibold tabular-nums">{children}</span>
    </span>
  )
}

function WeekStrip({
  days,
  selected,
  today,
  onSelect,
  progressOf,
}: {
  days: LocalDate[]
  selected: LocalDate
  today: LocalDate
  onSelect: (d: LocalDate) => void
  progressOf: (d: LocalDate) => DayProgress
}) {
  const pill = 'grid h-8 place-items-center rounded-full bg-surface px-3 text-xs shadow-card ring-1 ring-border/60 hover:bg-surface-2'
  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <button className={cn(pill, 'w-8 px-0')} onClick={() => onSelect(addDays(selected, -7))} aria-label="สัปดาห์ก่อน">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-medium">
          {formatDate(days[0], 'short')} – {formatDate(days[6], 'short')}
        </span>
        <button className={cn(pill, 'w-8 px-0')} onClick={() => onSelect(addDays(selected, 7))} aria-label="สัปดาห์ถัดไป">
          <ChevronRight className="h-4 w-4" />
        </button>
        {selected !== today && (
          <button className={pill} onClick={() => onSelect(today)}>
            วันนี้
          </button>
        )}
      </div>
      <div className="grid grid-cols-7 gap-2">
        {days.map((d) => {
          const p = progressOf(d)
          const active = d === selected
          return (
            <button
              key={d}
              onClick={() => onSelect(d)}
              aria-pressed={active}
              className={cn(
                'flex flex-col items-center gap-1.5 rounded-2xl py-3 text-xs transition-colors',
                active ? 'bg-fg text-bg' : 'bg-surface shadow-card ring-1 ring-border/60 hover:bg-surface-2',
                d === today && !active && 'ring-2 ring-fg/40',
              )}
            >
              <span className={active ? 'opacity-80' : 'text-muted'}>{formatDate(d, 'weekday')}</span>
              <Ring value={p.total ? p.done / p.total : 0} active={active}>
                {Number(d.slice(8))}
              </Ring>
            </button>
          )
        })}
      </div>
    </section>
  )
}

/* ---------------- Category cards ---------------- */

function CategoryCards({ tasks, date }: { tasks: Task[]; date: LocalDate }) {
  const dialogs = useDialogs()
  const groups = groupByCategory(tasks).slice(0, 3)
  if (groups.length === 0)
    return (
      <section className={cn(card, 'flex items-center justify-between gap-3 p-6 text-sm text-muted')}>
        ยังไม่มีงานในวันนี้
        <button className="rounded-full bg-fg px-4 py-1.5 text-xs font-medium text-bg" onClick={() => dialogs.openTask({ date })}>
          + เพิ่มงาน
        </button>
      </section>
    )
  return (
    <section
      className={cn(
        card,
        'grid divide-y divide-border/70 md:divide-x md:divide-y-0',
        ['', 'md:grid-cols-1', 'md:grid-cols-2', 'md:grid-cols-3'][groups.length],
      )}
    >
      {groups.map((g, i) => {
        const pct = Math.round((g.done / g.tasks.length) * 100)
        return (
          <div key={g.name} className="flex flex-col p-5">
            <div className="flex items-baseline justify-between">
              <h3 className="font-semibold">{g.name}</h3>
              <span className="text-2xl font-semibold tabular-nums">{pct}%</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: STONE[[2, 1, 0][i]] }} />
            </div>
            <p className="mt-2 text-xs text-muted">
              เสร็จ {g.done} จาก {g.tasks.length}
            </p>
            <ul className="mt-2 flex-1 space-y-1 text-sm">
              {g.tasks.slice(0, 4).map((t) => (
                <li key={t.id} className={cn('flex items-center gap-2', t.status === 'completed' && 'text-muted line-through')}>
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-fg/40" />
                  <span className="truncate">{t.title}</span>
                  {t.startTime && <span className="ml-auto shrink-0 text-xs text-muted">{t.startTime}</span>}
                </li>
              ))}
            </ul>
            <Link to="/planner?view=day" className="mt-3 inline-flex items-center gap-1 text-xs text-muted hover:text-fg">
              เปิด <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        )
      })}
    </section>
  )
}

/* ---------------- Panels ---------------- */

function Panel({ title, count, onAdd, children, action }: { title: string; count?: string; onAdd?: () => void; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className={cn(card, 'p-5')}>
      <header className="mb-3 flex items-center gap-2">
        <h2 className="flex-1 font-semibold">{title}</h2>
        {count && <span className="text-xs text-muted tabular-nums">{count}</span>}
        {action}
        {onAdd && (
          <button onClick={onAdd} className="grid h-7 w-7 place-items-center rounded-full bg-fg text-bg" aria-label={`เพิ่มใน ${title}`}>
            <Plus className="h-4 w-4" />
          </button>
        )}
      </header>
      {children}
    </section>
  )
}

function Tick({ done, onClick, label }: { done: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={done}
      aria-label={label}
      className={cn(
        'grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition-colors',
        done ? 'border-[#7fae86] bg-[#7fae86] text-white' : 'border-border-strong hover:border-fg/50',
      )}
    >
      {done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
    </button>
  )
}

function Schedule({ tasks, date }: { tasks: Task[]; date: LocalDate }) {
  const dialogs = useDialogs()
  const actions = useTaskActions()
  const list = [...tasks].sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99'))
  const done = list.filter((t) => t.status === 'completed').length
  return (
    <Panel title={`ตาราง${weekdayLong(date)}`} count={`${done}/${list.length}`} onAdd={() => dialogs.openTask({ date })}>
      {list.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">ยังว่างอยู่ กด + เพื่อเพิ่มงาน</p>
      ) : (
        <ul className="space-y-1">
          {list.map((t) => (
            <li key={t.id} className="flex items-start gap-3 rounded-xl px-1 py-2 hover:bg-surface-2/60">
              <Tick done={t.status === 'completed'} onClick={() => actions.toggle(t)} label={t.title} />
              <span className="w-12 shrink-0 pt-0.5 text-xs text-muted tabular-nums">{t.startTime ?? '—'}</span>
              <button className="min-w-0 flex-1 text-left" onClick={() => actions.edit(t)}>
                <span className={cn('block text-sm', t.status === 'completed' && 'text-muted line-through')}>{t.title}</span>
                {t.notes && <span className="block truncate text-xs text-muted">{t.notes}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function Trackers({ habits, idx, date }: { habits: Habit[]; idx: Map<string, number>; date: LocalDate }) {
  const dialogs = useDialogs()
  const toast = useToast()
  const todays = habits.filter((h) => isHabitScheduled(h, date))
  const single = todays.filter((h) => h.target <= 1)
  const multi = todays.filter((h) => h.target > 1)
  const done = todays.filter((h) => isHabitDone(h, idx, date)).length
  const check = (h: Habit) => checkInHabit(h, date).catch(toast.error)
  return (
    <Panel title="Trackers" count={`${done}/${todays.length}`} onAdd={() => dialogs.openHabit()}>
      {todays.length === 0 && <p className="py-6 text-center text-sm text-muted">ยังไม่มีนิสัยสำหรับวันนี้</p>}
      <ul className="space-y-1">
        {single.map((h) => (
          <li key={h.id} className="flex items-center gap-3 rounded-xl px-1 py-2 hover:bg-surface-2/60">
            <Tick done={isHabitDone(h, idx, date)} onClick={() => check(h)} label={h.name} />
            <span className="text-sm">
              {h.icon} {h.name}
            </span>
          </li>
        ))}
      </ul>
      {multi.map((h) => {
        const n = habitCount(idx, h.id, date)
        return (
          <div key={h.id} className="mt-3 border-t border-border/70 pt-3">
            <div className="flex items-center justify-between text-sm">
              <span>
                {h.icon} {h.name}
              </span>
              <span className="text-xs text-muted">
                {n} / {h.target} {h.unit}
              </span>
            </div>
            <button className="mt-2 flex flex-wrap gap-1" onClick={() => check(h)} aria-label={`เช็กอิน ${h.name}`}>
              {Array.from({ length: Math.min(h.target, 12) }, (_, i) => (
                <Droplet
                  key={i}
                  className={cn('h-5 w-5 transition-colors', i < n ? 'fill-[#7fb3d9] text-[#7fb3d9]' : 'text-border-strong')}
                />
              ))}
            </button>
          </div>
        )
      })}
    </Panel>
  )
}

function ComingUp({ tasks, from }: { tasks: Task[]; from: LocalDate }) {
  const to = addDays(from, 7)
  const list = tasks
    .filter((t) => t.date && t.date > from && t.date <= to && t.status !== 'completed')
    .sort((a, b) => (a.date! + (a.startTime ?? '')).localeCompare(b.date! + (b.startTime ?? '')))
    .slice(0, 5)
  return (
    <Panel
      title="กำลังจะมาถึง"
      action={
        <Link to="/planner?view=month" className="rounded-full bg-surface-2 px-3 py-1 text-xs hover:bg-surface-3">
          ปฏิทิน
        </Link>
      }
    >
      {list.length === 0 ? (
        <p className="text-sm text-muted">ไม่มีอะไรใน 7 วันข้างหน้า</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {list.map((t) => (
            <li key={t.id} className="flex gap-2">
              <span className="w-14 shrink-0 text-xs text-muted">{formatDate(t.date!, 'short')}</span>
              <span className="truncate">{t.title}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function Reminders({ tasks }: { tasks: Task[] }) {
  const dialogs = useDialogs()
  const actions = useTaskActions()
  return (
    <Panel title="Reminders" count={`${tasks.length} รายการ`} onAdd={() => dialogs.openTask({ date: null })}>
      {tasks.length === 0 ? (
        <p className="text-sm text-muted">ไม่มีเรื่องค้าง เพิ่มเรื่องที่ต้องจำได้ด้วย + (จะอยู่จนกว่าจะติ๊กออก)</p>
      ) : (
        <ul className="space-y-1">
          {tasks.slice(0, 6).map((t) => (
            <li key={t.id} className="flex items-center gap-3 py-1">
              <Tick done={false} onClick={() => actions.toggle(t)} label={t.title} />
              <span className="truncate text-sm">{t.title}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function HealthMini({ log, date }: { log?: HealthLog; date: LocalDate }) {
  const dialogs = useDialogs()
  return (
    <Panel title="สุขภาพ" count={log ? 'เช็กอินแล้ว' : 'ยังไม่เช็กอิน'} onAdd={() => dialogs.openHealth(date)}>
      {log ? (
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            ['นอน', log.sleepHours != null ? `${log.sleepHours} ชม.` : '—'],
            ['พลังงาน', log.energy != null ? `${log.energy}/10` : '—'],
            ['ออกกำลัง', log.exerciseMinutes != null ? `${log.exerciseMinutes} น.` : '—'],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-surface-2 py-2">
              <dt className="text-[11px] text-muted">{k}</dt>
              <dd className="text-sm font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-muted">กด + เพื่อบันทึกการนอนและพลังงานของวันนี้</p>
      )}
    </Panel>
  )
}
