import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, ChevronLeft, ChevronRight, Droplet } from 'lucide-react'
import { db } from '@/db/db'
import type { Habit, HealthLog, Task } from '@/domain/schemas'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { useToast } from '@/components/feedback'
import { CardSkeleton } from '@/components/ui/primitives'
import { lift, Panel, softCard, SoftBar, STONE, Tick } from '@/components/ui/soft'
import { useTaskActions } from '@/features/tasks/TaskItem'
import { useTaskSwipe } from '@/features/tasks/useTaskSwipe'
import { SwipeRow } from '@/components/ui/SwipeRow'
import { habitCount, isHabitDone, isHabitScheduled, logIndex, isHealthCheckedIn } from '@/lib/analytics'
import { addDays, eachDay, formatDate, nowTime, startOfWeek, weekdayLong, type LocalDate } from '@/lib/date'
import { celebrate } from '@/lib/celebrate'
import { MoodPicker } from '@/features/mood/MoodPicker'
import { useCountUp } from '@/lib/useCountUp'
import { cn } from '@/lib/utils'
import { checkInHabit } from '@/services/habits'
import { areaCards, dayProgress, selfCareStats, type AreaCardData, type DayProgress } from './todayStats'

export function TodayPage() {
  const { today, settings } = useApp()
  const [selected, setSelected] = useState<LocalDate>(today)
  const weekStart = startOfWeek(selected, settings.weekStartsOn)
  const weekDays = eachDay(weekStart, addDays(weekStart, 6))

  const data = useLiveQuery(async () => {
    const [tasks, habits, logs, health] = await Promise.all([
      db.tasks.where('date').between(weekStart, addDays(weekStart, 13), true, true).toArray(),
      db.habits
        .orderBy('order')
        .filter((h) => !h.archived)
        .toArray(),
      db.habitLogs.where('date').between(weekStart, addDays(weekStart, 6), true, true).toArray(),
      db.healthLogs.where('date').between(weekStart, addDays(weekStart, 6), true, true).toArray(),
    ])
    const [undated, careItems, careLogs, workouts] = await Promise.all([
      db.tasks.filter((t) => !t.date && t.status !== 'completed').toArray(),
      db.selfCareItems
        .orderBy('order')
        .filter((i) => !i.archived)
        .toArray(),
      db.selfCareLogs.where('date').between(weekStart, addDays(weekStart, 6), true, true).toArray(),
      db.workouts.where('date').between(weekStart, addDays(weekStart, 6), true, true).toArray(),
    ])
    return {
      tasks,
      habits,
      logs,
      health,
      undated,
      careItems,
      careLogs,
      workouts,
    }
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
      selfCareStats(data.careItems, data.careLogs, d),
    )
  const p = progressOf(selected)
  const dayTasks = data.tasks.filter((t) => t.date === selected)
  const cards = areaCards({
    tasks: dayTasks,
    workouts: data.workouts.filter((w) => w.date === selected),
    care: selfCareStats(data.careItems, data.careLogs, selected),
  })

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Hero date={selected} today={today} progress={p} log={data.health.find((h) => h.date === selected)} />
      <div className="animate-rise" style={{ '--i': 1 } as React.CSSProperties}>
        <WeekStrip days={weekDays} selected={selected} today={today} onSelect={setSelected} progressOf={progressOf} />
      </div>
      <div className="animate-rise" style={{ '--i': 2 } as React.CSSProperties}>
        <CategoryCards cards={cards} date={selected} />
      </div>
      <div className="animate-rise grid gap-4 lg:grid-cols-[1.25fr_1fr_0.9fr]" style={{ '--i': 3 } as React.CSSProperties}>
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

function greeting(hhmm: string) {
  const h = Number(hhmm.slice(0, 2))
  if (h >= 5 && h < 11) return { text: 'อรุณสวัสดิ์', emoji: '☀️' }
  if (h >= 11 && h < 13) return { text: 'สวัสดีตอนเที่ยง', emoji: '🍱' }
  if (h >= 13 && h < 17) return { text: 'สวัสดีตอนบ่าย', emoji: '🌤️' }
  if (h >= 17 && h < 21) return { text: 'สวัสดีตอนเย็น', emoji: '🌇' }
  return { text: 'ราตรีสวัสดิ์', emoji: '🌙' }
}

function moodLine(pct: number, total: number, isToday: boolean) {
  if (!isToday) return null
  if (total === 0) return 'วันนี้ยังว่างอยู่ เพิ่มสิ่งที่อยากทำกันเลย ✨'
  if (pct === 0) return 'เริ่มจากเรื่องเล็ก ๆ สักอย่างก่อนนะ 💪'
  if (pct < 50) return 'เริ่มได้ดีแล้ว ไปต่อกัน!'
  if (pct < 100) return 'อีกนิดเดียว ใกล้ครบแล้ว 🔥'
  return 'ครบ 100% แล้ว เก่งมาก! 🎉'
}

function Hero({ date, today, progress, log }: { date: LocalDate; today: LocalDate; progress: DayProgress; log?: HealthLog }) {
  const { settings, minute } = useApp()
  const toast = useToast()
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0
  const shown = Math.round(useCountUp(pct))
  const weekday = weekdayLong(date)
  const isToday = date === today
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hello = useMemo(() => greeting(nowTime()), [minute])
  const name = settings.userName.trim()
  const mood = moodLine(pct, progress.total, isToday)

  // celebrate the moment today's last item is ticked off (not on page load)
  const prev = useRef<{ date: string; pct: number } | null>(null)
  useEffect(() => {
    const before = prev.current
    prev.current = { date, pct }
    if (before && before.date === date && isToday && before.pct < 100 && pct === 100 && progress.total > 0) {
      celebrate()
      toast.success(`ครบทุกอย่างของวันนี้แล้ว${name ? ` ${name}` : ''} 🎉`)
    }
  }, [date, pct, isToday, progress.total, name, toast])

  return (
    <section className={cn(softCard, 'animate-rise relative isolate overflow-hidden p-6 sm:p-8')}>
      {/* drifting colour blobs */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="animate-float absolute -left-16 -top-20 h-56 w-56 rounded-full blur-3xl" style={{ background: 'rgb(239 138 60 / .22)' }} />
        <div
          className="animate-float absolute -right-10 top-6 h-48 w-48 rounded-full blur-3xl"
          style={{
            background: 'rgb(232 154 160 / .24)',
            animationDelay: '-3s',
          }}
        />
        <div
          className="animate-float absolute bottom-[-5rem] left-1/3 h-56 w-56 rounded-full blur-3xl"
          style={{ background: 'rgb(127 174 134 / .2)', animationDelay: '-6s' }}
        />
      </div>
      <div className="grid items-center gap-6 md:grid-cols-[1fr_auto_minmax(220px,300px)]">
        <div>
          {isToday && (
            <p className="mb-2 text-sm font-medium text-fg-2">
              <span className="animate-wave mr-1">{hello.emoji}</span> {hello.text}
              {name && <>, {name}</>}
            </p>
          )}
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{weekday}</h1>
          <p className="mt-2 text-sm text-muted">
            {formatDate(date, 'medium')} · {isToday ? 'วันนี้' : date < today ? 'ย้อนดู' : 'วางแผนล่วงหน้า'}
          </p>
          {mood && <p className="mt-4 inline-flex rounded-full bg-surface/70 px-3 py-1 text-xs text-fg-2 ring-1 ring-border/60 backdrop-blur">{mood}</p>}
          {date <= today && (
            <div className="mt-5">
              <p className="mb-2 flex items-center gap-2 text-xs font-medium text-muted">
                {isToday ? 'วันนี้รู้สึกยังไง?' : 'วันนั้นรู้สึกยังไง?'}
                <Link to="/mood" className="rounded-full px-2 py-0.5 font-normal hover:bg-surface-2 hover:text-fg">
                  ดูปฏิทินอารมณ์ →
                </Link>
              </p>
              <MoodPicker key={date} date={date} mood={log?.mood} note={log?.moodNote} />
            </div>
          )}
        </div>
        <Stones parts={progress.parts} className="hidden md:block" />
        <div>
          <div className="flex items-center gap-4 md:block">
            <Stones parts={progress.parts} className="h-24 w-20 shrink-0 md:hidden" />
            <div>
              <div className={cn('text-5xl font-semibold tracking-tight tabular-nums sm:text-6xl', pct === 100 && 'text-shimmer')}>{shown}%</div>
              <p className="mt-1 text-xs text-muted">
                เสร็จ {progress.done} จาก {progress.total} · เหลือ {progress.total - progress.done}
              </p>
            </div>
          </div>
          <ul className="mt-4 space-y-2 text-sm">
            {progress.parts.map((part, i) => (
              <li key={part.key} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full ring-2 ring-surface" style={{ background: STONE[i] }} />
                <span className="flex-1 truncate text-fg-2">{part.label}</span>
                <span className="w-14 shrink-0 sm:w-16">
                  <SoftBar value={part.total ? part.done / part.total : 0} color={STONE[i]} />
                </span>
                <span className="w-9 text-right text-xs text-muted tabular-nums">
                  {part.done}/{part.total}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

/** Stacked pebbles – each stone fills left-to-right with that area's completion. */
function Stones({ parts, className }: { parts: DayProgress['parts']; className?: string }) {
  const uid = useId()
  const sizes = [
    { w: 120, h: 34 },
    { w: 100, h: 30 },
    { w: 84, h: 28 },
    { w: 66, h: 24 },
  ]
  const W = 140
  const tops = sizes.reduce<number[]>((acc, s, i) => [...acc, (i ? acc[i - 1] : 150) - (s.h - 3)], [])
  return (
    <svg viewBox={`0 0 ${W} 160`} className={cn('mx-auto h-40 w-36', className)} aria-hidden>
      <ellipse cx={W / 2} cy={154} rx={62} ry={5} fill="currentColor" className="text-fg/10" />
      {parts.map((part, i) => {
        const { w, h } = sizes[i]
        const y = tops[i]
        const x = (W - w) / 2
        const ratio = part.total ? part.done / part.total : 0
        const id = `stone-${uid}-${i}`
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
        <circle cx={17} cy={17} r={r} fill="none" strokeWidth={2.5} stroke={active ? 'color-mix(in srgb, var(--bg) 25%, transparent)' : 'var(--surface-3)'} />
        <circle
          cx={17}
          cy={17}
          r={r}
          fill="none"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value)}
          stroke={active ? 'var(--bg)' : value >= 1 ? '#7fae86' : 'var(--fg)'}
          style={{
            transition: 'stroke-dashoffset .7s cubic-bezier(.2,.8,.2,1)',
          }}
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
                'flex flex-col items-center gap-1.5 rounded-2xl py-3 text-xs transition-all duration-300 active:scale-95',
                active ? 'scale-[1.04] bg-fg text-bg shadow-pop' : 'bg-surface/90 shadow-card ring-1 ring-border/60 hover:-translate-y-0.5 hover:bg-surface',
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

function CategoryCards({ cards, date }: { cards: AreaCardData[]; date: LocalDate }) {
  const dialogs = useDialogs()
  if (cards.length === 0)
    return (
      <section className={cn(softCard, 'flex items-center justify-between gap-3 p-6 text-sm text-muted')}>
        ยังไม่มีงานในวันนี้
        <button className="rounded-full bg-fg px-4 py-1.5 text-xs font-medium text-bg" onClick={() => dialogs.openTask({ date })}>
          + เพิ่มงาน
        </button>
      </section>
    )
  return (
    <section className={cn('grid gap-4', ['', 'md:grid-cols-1', 'md:grid-cols-2', 'md:grid-cols-3'][cards.length])}>
      {cards.map((c, i) => {
        const pct = Math.round(c.value * 100)
        const color = STONE[[2, 0, 1][i]]
        return (
          <div
            key={c.key}
            className={cn(softCard, lift, 'flex flex-col p-5')}
            style={{
              backgroundImage: `linear-gradient(160deg, ${color}2e 0%, transparent 45%)`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-semibold">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{
                    background: color,
                    boxShadow: `0 0 0 4px ${color}33`,
                  }}
                />
                {c.title}
              </h3>
              <span className="text-2xl font-semibold tabular-nums">{pct}%</span>
            </div>
            <div className="mt-3">
              <SoftBar value={c.value} color={color} />
            </div>
            <p className="mt-2 text-xs text-muted">{c.sub}</p>
            <ul className="mt-2 flex-1 space-y-1 text-sm">
              {c.lines.slice(0, 4).map((l) => (
                <li key={l.id} className={cn('flex items-center gap-2', l.done && 'text-muted line-through')}>
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{
                      background: l.done ? 'var(--border-strong)' : color,
                    }}
                  />
                  <span className="truncate">{l.text}</span>
                  {l.right && <span className="ml-auto shrink-0 text-xs text-muted no-underline">{l.right}</span>}
                </li>
              ))}
            </ul>
            <Link to={c.to} className="group mt-3 inline-flex items-center gap-1 text-xs text-muted hover:text-fg">
              เปิด <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        )
      })}
    </section>
  )
}

/* ---------------- Panels ---------------- */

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
            <ScheduleRow key={t.id} task={t} actions={actions} />
          ))}
        </ul>
      )}
    </Panel>
  )
}

function ScheduleRow({ task: t, actions }: { task: Task; actions: ReturnType<typeof useTaskActions> }) {
  const swipe = useTaskSwipe(t)
  return (
    <li>
      <SwipeRow start={swipe.start} end={swipe.end} className="rounded-xl">
        <div className="flex items-start gap-3 rounded-xl px-1 py-2 hover:bg-surface-2/60">
          <Tick done={t.status === 'completed'} onClick={() => actions.toggle(t)} label={t.title} />
          <span className="w-12 shrink-0 pt-0.5 text-xs text-muted tabular-nums">{t.startTime ?? '—'}</span>
          <button className="min-w-0 flex-1 text-left" onClick={() => actions.edit(t)}>
            <span className={cn('block text-sm', t.status === 'completed' && 'text-muted line-through')}>{t.title}</span>
            {t.notes && <span className="block truncate text-xs text-muted">{t.notes}</span>}
          </button>
        </div>
      </SwipeRow>
    </li>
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
                <Droplet key={i} className={cn('h-5 w-5 transition-colors', i < n ? 'fill-[#7fb3d9] text-[#7fb3d9]' : 'text-border-strong')} />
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
    <Panel title="สุขภาพ" count={isHealthCheckedIn(log) ? 'เช็กอินแล้ว' : 'ยังไม่เช็กอิน'} onAdd={() => dialogs.openHealth(date)}>
      {log && isHealthCheckedIn(log) ? (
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
