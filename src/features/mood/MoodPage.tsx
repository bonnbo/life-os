/** Mood Diary – a cute month calendar of how each day felt, plus the month's story. */
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { db } from '@/db/db'
import type { HealthLog } from '@/domain/schemas'
import { useApp } from '@/app/AppProvider'
import { CardSkeleton } from '@/components/ui/primitives'
import { addMonths, dayOfWeek, eachDay, endOfMonth, formatDate, formatMonth, startOfMonth, weekdayLong, weekdayShort } from '@/lib/date'
import { cn } from '@/lib/utils'
import { goodStreak, moodCheer, MOODS, moodOf, moodStats } from './mood'
import { MoodPicker } from './MoodPicker'

const paper = 'rounded-[32px] bg-surface/90 shadow-card ring-1 ring-border/60'

export function MoodPage() {
  const { today, settings } = useApp()
  const [month, setMonth] = useState(() => startOfMonth(today))
  const [selected, setSelected] = useState(today)
  const from = startOfMonth(month)
  const to = endOfMonth(month)
  const logs = useLiveQuery(() => db.healthLogs.where('date').between(from, to, true, true).toArray(), [from, to])
  const byDate = useMemo(() => new Map((logs ?? []).map((l) => [l.date, l])), [logs])

  if (!logs) return <CardSkeleton rows={8} />

  const days = eachDay(from, to)
  const lead = (dayOfWeek(from) - settings.weekStartsOn + 7) % 7
  const weekdays = Array.from({ length: 7 }, (_, i) => (i + settings.weekStartsOn) % 7)
  const stats = moodStats(logs)
  const avgMood = stats.avg != null ? moodOf(Math.round(stats.avg)) : undefined
  const pastDays = days.filter((d) => d <= today).length
  const streak = goodStreak(logs)
  const sel = byDate.get(selected)
  const isCurrent = from === startOfMonth(today)
  const goMonth = (n: number) => {
    const m = addMonths(month, n)
    setMonth(m)
    setSelected(startOfMonth(today) === m ? today : m)
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      {/* title */}
      <section className={cn(paper, 'animate-rise relative isolate overflow-hidden px-6 py-6 sm:px-8')}>
        <Sprinkles />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-fg-2">Mood Diary 🌈</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">วันนี้รู้สึกยังไงบ้าง?</h1>
            <p className="mt-1 text-sm text-muted">{moodCheer(stats.avg, stats.count)}</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => goMonth(-1)} className="grid h-10 w-10 place-items-center rounded-full bg-surface shadow-card ring-1 ring-border/60 transition-transform hover:-translate-x-0.5 active:scale-90" aria-label="เดือนก่อน">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[132px] rounded-full bg-fg px-4 py-2 text-center text-sm font-semibold text-bg shadow-card">{formatMonth(month)}</span>
            <button onClick={() => goMonth(1)} className="grid h-10 w-10 place-items-center rounded-full bg-surface shadow-card ring-1 ring-border/60 transition-transform hover:translate-x-0.5 active:scale-90" aria-label="เดือนถัดไป">
              <ChevronRight className="h-4 w-4" />
            </button>
            {!isCurrent && (
              <button
                onClick={() => {
                  setMonth(startOfMonth(today))
                  setSelected(today)
                }}
                className="h-10 rounded-full bg-surface px-4 text-xs shadow-card ring-1 ring-border/60">
                เดือนนี้
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        {/* calendar */}
        <section className={cn(paper, 'animate-rise relative p-3 pt-7 sm:p-6 sm:pt-9')} style={{ '--i': 1 } as React.CSSProperties}>
          <Tape className="left-8 -rotate-6" color="#e89aa0" />
          <Tape className="right-10 rotate-3" color="#7fae86" />
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
            {weekdays.map((w) => (
              <div key={w} className={cn('pb-1 text-center text-[11px] font-semibold sm:text-xs', w === 0 ? 'text-[#e89aa0]' : w === 6 ? 'text-[#6b9ac4]' : 'text-muted')}>
                {weekdayShort(w)}
              </div>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <div key={`x${i}`} />
            ))}
            {days.map((d, i) => (
              <DayCell key={d} date={d} log={byDate.get(d)} today={today} selected={d === selected} index={i} onSelect={() => setSelected(d)} />
            ))}
          </div>
          {/* legend */}
          <div className="mt-5 flex flex-wrap justify-center gap-1.5 sm:gap-2">
            {MOODS.map((m) => (
              <span key={m.value} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs" style={{ background: `${m.color}24` }}>
                <span className="text-base leading-none">{m.emoji}</span>
                {m.label}
                <b className="ml-0.5 tabular-nums">{stats.freq.get(m.value) ?? 0}</b>
              </span>
            ))}
          </div>
        </section>

        {/* selected day + month story */}
        <div className="space-y-4">
          <DayPanel date={selected} log={sel} today={today} />

          <section className={cn(paper, 'animate-rise p-5')} style={{ '--i': 3 } as React.CSSProperties}>
            <h2 className="mb-3 font-semibold">สรุปเดือนนี้</h2>
            <div className="grid grid-cols-3 gap-2 text-center">
              <Stat big={avgMood?.emoji ?? '🫥'} label={avgMood ? `เฉลี่ย ${avgMood.label}` : 'ยังไม่มีข้อมูล'} />
              <Stat big={`${stats.count}`} label={`บันทึกแล้ว / ${pastDays} วัน`} />
              <Stat big={`${streak}🔥`} label="วันดีติดกันนานสุด" />
            </div>
            {stats.count > 0 && (
              <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                {MOODS.map((m) => {
                  const n = stats.freq.get(m.value) ?? 0
                  return n ? <span key={m.value} className="transition-[width] duration-700" style={{ width: `${(n / stats.count) * 100}%`, background: m.color }} title={`${m.label} ${n} วัน`} /> : null
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      <MoodFlow days={days} byDate={byDate} today={today} onSelect={setSelected} selected={selected} />
      <NotesWall logs={logs} onSelect={setSelected} />
    </div>
  )
}

function DayCell({ date, log, today, selected, index, onSelect }: { date: string; log?: HealthLog; today: string; selected: boolean; index: number; onSelect: () => void }) {
  const m = moodOf(log?.mood)
  const future = date > today
  const isToday = date === today
  const day = Number(date.slice(8))
  return (
    <button
      type="button"
      disabled={future}
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`${formatDate(date, 'medium')}${m ? ` – ${m.label}` : ' – ยังไม่ได้บันทึก'}`}
      className={cn(
        'group animate-rise relative flex aspect-square flex-col items-center justify-center rounded-[14px] transition-all duration-300 sm:rounded-[24px]',
        'disabled:cursor-default disabled:opacity-35',
        !future && 'hover:-translate-y-0.5 hover:shadow-card active:scale-95',
        !m && !future && 'border border-dashed border-border-strong/80 bg-surface sm:border-2',
        !m && future && 'bg-surface-2/60',
        selected && 'z-10 scale-[1.06] shadow-pop ring-2 ring-fg',
      )}
      style={{ ...(m ? { background: `linear-gradient(160deg, ${m.color}40, ${m.color}1c)` } : {}), animationDelay: `${Math.min(index, 30) * 15}ms` }}
    >
      <span
        className={cn(
          'absolute left-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full px-0.5 text-[9px] font-semibold tabular-nums sm:left-1.5 sm:top-1.5 sm:h-6 sm:min-w-6 sm:px-1 sm:text-xs',
          isToday ? 'bg-fg text-bg' : 'text-fg-2',
        )}
      >
        {day}
      </span>
      {m ? (
        <span className={cn('mt-2 text-[21px] leading-none transition-transform duration-300 group-hover:rotate-[-8deg] group-hover:scale-110 sm:mt-0 sm:text-[40px]', selected && 'animate-tick')}>{m.emoji}</span>
      ) : (
        !future && <span className="hidden text-lg text-muted/70 transition-transform group-hover:scale-125 sm:inline">+</span>
      )}
      {log?.moodNote && <span className="absolute right-1.5 bottom-1.5 h-1.5 w-1.5 rounded-full bg-fg/50 sm:right-2 sm:bottom-2" title="มีบันทึก" />}
    </button>
  )
}

function DayPanel({ date, log, today }: { date: string; log?: HealthLog; today: string }) {
  const m = moodOf(log?.mood)
  return (
    <section className={cn(paper, 'animate-rise relative overflow-hidden p-5')} style={{ '--i': 2 } as React.CSSProperties}>
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full blur-2xl" style={{ background: m ? `${m.color}55` : 'var(--surface-3)' }} />
      <p className="text-xs text-muted">{date === today ? 'วันนี้' : weekdayLong(date)}</p>
      <h2 className="text-lg font-semibold">{formatDate(date, 'long')}</h2>
      <div className="mt-3 flex items-center gap-3">
        <span key={`${date}-${log?.mood}`} className="animate-tick text-6xl leading-none">
          {m?.emoji ?? '🫧'}
        </span>
        <div>
          <p className="font-semibold">{m ? `รู้สึก${m.label}` : 'ยังไม่ได้บันทึก'}</p>
          {log && (log.energy != null || log.sleepHours != null) && (
            <p className="text-xs text-muted">
              {log.sleepHours != null && `นอน ${log.sleepHours} ชม.`}
              {log.sleepHours != null && log.energy != null && ' · '}
              {log.energy != null && `พลังงาน ${log.energy}/10`}
            </p>
          )}
        </div>
      </div>
      {log?.moodNote && <p className="relative mt-3 rounded-2xl rounded-tl-sm bg-surface-2 px-3 py-2 text-sm text-fg-2">“{log.moodNote}”</p>}
      <div className="mt-4 border-t border-border/70 pt-3">
        <p className="mb-2 text-xs text-muted">{m ? 'เปลี่ยนความรู้สึกได้' : 'เลือกความรู้สึกของวันนี้'}</p>
        <MoodPicker key={date} date={date} mood={log?.mood} note={log?.moodNote} compact />
      </div>
    </section>
  )
}

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <div className="rounded-2xl bg-surface-2/80 px-2 py-3">
      <div className="text-2xl font-semibold leading-none tabular-nums">{big}</div>
      <div className="mt-1.5 text-[11px] leading-tight text-muted">{label}</div>
    </div>
  )
}

/** Wavy line of the month's moods – dots are the days that were logged. */
function MoodFlow({ days, byDate, today, selected, onSelect }: { days: string[]; byDate: Map<string, HealthLog>; today: string; selected: string; onSelect: (d: string) => void }) {
  const W = 100
  const H = 40
  const pts = days
    .map((d, i) => ({ d, i, m: moodOf(byDate.get(d)?.mood) }))
    .filter((p): p is { d: string; i: number; m: NonNullable<ReturnType<typeof moodOf>> } => !!p.m && p.d <= today)
  if (pts.length < 2) return null
  const x = (i: number) => (days.length > 1 ? (i / (days.length - 1)) * W : W / 2)
  const y = (v: number) => H - 4 - ((v - 1) / 4) * (H - 8)
  // smooth path (Catmull-Rom → Bézier)
  let path = `M ${x(pts[0].i)} ${y(pts[0].m.value)}`
  for (let k = 0; k < pts.length - 1; k++) {
    const p0 = pts[k - 1] ?? pts[k]
    const p1 = pts[k]
    const p2 = pts[k + 1]
    const p3 = pts[k + 2] ?? p2
    const c1x = x(p1.i) + (x(p2.i) - x(p0.i)) / 6
    const c1y = y(p1.m.value) + (y(p2.m.value) - y(p0.m.value)) / 6
    const c2x = x(p2.i) - (x(p3.i) - x(p1.i)) / 6
    const c2y = y(p2.m.value) - (y(p3.m.value) - y(p1.m.value)) / 6
    path += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x(p2.i)} ${y(p2.m.value)}`
  }
  return (
    <section className={cn(paper, 'animate-rise p-5')} style={{ '--i': 4 } as React.CSSProperties}>
      <h2 className="mb-1 font-semibold">กราฟความรู้สึก</h2>
      <p className="mb-3 text-xs text-muted">ยิ่งสูงยิ่งอารมณ์ดี · แตะอีโมจิเพื่อดูวันนั้น</p>
      <div className="relative h-40 sm:h-48">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="moodflow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef8a3c" />
              <stop offset="35%" stopColor="#7fae86" />
              <stop offset="65%" stopColor="#d8cbb8" />
              <stop offset="100%" stopColor="#c4484c" />
            </linearGradient>
          </defs>
          {[1, 2, 3, 4, 5].map((v) => (
            <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={0.3} strokeDasharray="1 1.5" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={path} fill="none" stroke="url(#moodflow)" strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {pts.map((p) => (
          <button
            key={p.d}
            type="button"
            onClick={() => onSelect(p.d)}
            className={cn('absolute -translate-x-1/2 -translate-y-1/2 text-[13px] leading-none transition-transform hover:scale-125 sm:text-xl', p.d === selected && 'scale-150')}
            style={{ left: `${(x(p.i) / W) * 100}%`, top: `${(y(p.m.value) / H) * 100}%` }}
            aria-label={`${formatDate(p.d, 'medium')} – ${p.m.label}`}
          >
            {p.m.emoji}
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-muted tabular-nums">
        <span>{formatDate(days[0], 'short')}</span>
        <span>{formatDate(days[days.length - 1], 'short')}</span>
      </div>
    </section>
  )
}

/** Sticky notes of the days with a written reason. */
function NotesWall({ logs, onSelect }: { logs: HealthLog[]; onSelect: (d: string) => void }) {
  const notes = logs.filter((l) => l.moodNote && l.mood).sort((a, b) => b.date.localeCompare(a.date))
  if (!notes.length) return null
  const tilt = ['-rotate-1', 'rotate-1', 'rotate-0', '-rotate-2', 'rotate-2']
  return (
    <section className="animate-rise" style={{ '--i': 5 } as React.CSSProperties}>
      <h2 className="mb-3 px-1 font-semibold">บันทึกความรู้สึก 📝</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {notes.map((l, i) => {
          const m = moodOf(l.mood)!
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => {
                onSelect(l.date)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              className={cn('rounded-2xl p-4 text-left shadow-card transition-transform hover:rotate-0 hover:-translate-y-1', tilt[i % tilt.length])}
              style={{ background: `linear-gradient(160deg, ${m.color}38, ${m.color}14), var(--surface)` }}
            >
              <div className="flex items-center gap-2 text-xs text-muted">
                <span className="text-xl">{m.emoji}</span>
                {formatDate(l.date, 'medium')}
              </div>
              <p className="mt-2 text-sm text-fg">{l.moodNote}</p>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function Tape({ className, color }: { className?: string; color: string }) {
  return <span aria-hidden className={cn('absolute -top-2.5 h-6 w-20 rounded-sm opacity-70 shadow-sm', className)} style={{ background: `repeating-linear-gradient(45deg, ${color}aa 0 6px, ${color}77 6px 12px)` }} />
}

function Sprinkles() {
  const items = ['✨', '🌸', '☁️', '💛', '🌱']
  const pos = ['right-[8%] top-3', 'right-[22%] bottom-3', 'right-[40%] top-4', 'right-[3%] bottom-5', 'right-[30%] top-1/2']
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 hidden sm:block">
      {items.map((e, i) => (
        <span key={e} className={cn('animate-float absolute text-xl opacity-60', pos[i])} style={{ animationDelay: `${-i * 1.7}s` }}>
          {e}
        </span>
      ))}
    </div>
  )
}
