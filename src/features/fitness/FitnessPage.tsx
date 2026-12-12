import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { db } from '@/db/db'
import { INTENSITIES, INTENSITY_LABEL, type Intensity, type Workout } from '@/domain/life'
import { useApp } from '@/app/AppProvider'
import { useToast } from '@/components/feedback'
import { Button, CardSkeleton } from '@/components/ui/primitives'
import { Field, Input, numOrNull } from '@/components/ui/form'
import { Chip, Panel, softCard, SoftHeader, STONE, Stepper } from '@/components/ui/soft'
import { addDays, addMonths, eachDay, endOfMonth, formatDate, formatMonth, startOfMonth, startOfWeek, weekdayShort, type LocalDate } from '@/lib/date'
import { cn } from '@/lib/utils'
import { createWorkout, deleteWorkout } from '@/services/life'
import { weekSummary } from './fitnessStats'

const TYPES = ['วิ่ง', 'เดิน', 'ยิม / เวท', 'โยคะ', 'ปั่นจักรยาน', 'ว่ายน้ำ', 'HIIT', 'ยืดเหยียด']

export function FitnessPage() {
  const { today, settings } = useApp()
  const [weekStart, setWeekStart] = useState(startOfWeek(today, settings.weekStartsOn))
  const [month, setMonth] = useState(startOfMonth(today))
  const weekEnd = addDays(weekStart, 6)

  const data = useLiveQuery(async () => {
    const from = weekStart < month ? weekStart : month
    const to = weekEnd > endOfMonth(month) ? weekEnd : endOfMonth(month)
    return db.workouts.where('date').between(from, to, true, true).toArray()
  }, [weekStart, month])

  if (!data) return <CardSkeleton rows={6} />
  const week = data.filter((w) => w.date >= weekStart && w.date <= weekEnd)
  const sum = weekSummary(week)

  return (
    <div className="mx-auto max-w-6xl">
      <SoftHeader
        title="Fitness"
        subtitle="บันทึกการออกกำลังกาย"
        actions={
          <Stepper
            label={`${formatDate(weekStart, 'short')} – ${formatDate(weekEnd, 'short')}`}
            onPrev={() => setWeekStart(addDays(weekStart, -7))}
            onNext={() => setWeekStart(addDays(weekStart, 7))}
            onReset={weekStart !== startOfWeek(today, settings.weekStartsOn) ? () => setWeekStart(startOfWeek(today, settings.weekStartsOn)) : undefined}
            resetLabel="สัปดาห์นี้"
          />
        }
      />

      <section className={cn(softCard, 'mb-4 grid gap-6 p-6 sm:grid-cols-[auto_1fr]')}>
        <div>
          <p className="text-xs text-muted">ออกกำลังสัปดาห์นี้</p>
          <div className="text-5xl font-semibold tracking-tight tabular-nums">
            {sum.sessions} <span className="text-2xl text-muted">ครั้ง</span>
          </div>
          <p className="mt-1 text-xs text-muted">
            {sum.minutes} นาที · {sum.activeDays} วันที่ออก
          </p>
        </div>
        <div className="grid grid-cols-7 items-end gap-1.5 sm:gap-3">
          {eachDay(weekStart, weekEnd).map((d) => {
            const m = week.filter((w) => w.date === d).reduce((s, w) => s + w.minutes, 0)
            return (
              <div key={d} className="flex flex-col items-center gap-1">
                <div className="flex h-20 w-full items-end justify-center rounded-xl bg-surface-2">
                  <div className="w-full rounded-xl transition-[height]" style={{ height: `${Math.min(100, (m / 60) * 100)}%`, background: STONE[2] }} />
                </div>
                <span className={cn('text-[11px]', d === today ? 'font-semibold' : 'text-muted')}>{formatDate(d, 'weekday')}</span>
                <span className="text-[11px] text-muted tabular-nums">{m || ''}</span>
              </div>
            )
          })}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <AddWorkout today={today} />
          <Panel title="บันทึกสัปดาห์นี้" count={`${week.length} รายการ`}>
            <WorkoutLog list={week} />
          </Panel>
        </div>
        <Panel
          title="Training days"
          action={<Stepper label={formatMonth(month)} onPrev={() => setMonth(addMonths(month, -1))} onNext={() => setMonth(addMonths(month, 1))} />}
        >
          <TrainingCalendar month={month} workouts={data} today={today} weekStartsOn={settings.weekStartsOn} />
          <p className="mt-3 text-xs text-muted">
            เดือนนี้ออกกำลัง {new Set(data.filter((w) => w.date.startsWith(month.slice(0, 7))).map((w) => w.date)).size} วัน
          </p>
        </Panel>
      </div>
    </div>
  )
}

function AddWorkout({ today }: { today: LocalDate }) {
  const toast = useToast()
  const [type, setType] = useState(TYPES[0])
  const [minutes, setMinutes] = useState('30')
  const [date, setDate] = useState(today)
  const [time, setTime] = useState('')
  const [distance, setDistance] = useState('')
  const [intensity, setIntensity] = useState<Intensity>('moderate')
  const [notes, setNotes] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      await createWorkout({ date, type, minutes: Number(minutes), time: time || null, distanceKm: numOrNull(distance), intensity, notes })
      toast.success('บันทึกแล้ว 💪')
      setNotes('')
      setDistance('')
    } catch (err) {
      toast.error(err)
    }
  }

  return (
    <form onSubmit={submit} className={cn(softCard, 'space-y-3 p-5')}>
      <h2 className="font-semibold">บันทึกการออกกำลัง</h2>
      <div className="flex flex-wrap gap-1.5">
        {TYPES.map((t) => (
          <Chip key={t} active={type === t} onClick={() => setType(t)}>
            {t}
          </Chip>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="วันที่">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />}</Field>
        <Field label="เวลา">{(id) => <Input id={id} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
        <Field label="นาที" required>{(id) => <Input id={id} type="number" min={1} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} required />}</Field>
        <Field label="ระยะทาง (กม.)">{(id) => <Input id={id} type="number" min={0} step="0.1" inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} />}</Field>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted">ความหนัก</span>
        {INTENSITIES.map((i) => (
          <Chip key={i} active={intensity === i} onClick={() => setIntensity(i)}>
            {INTENSITY_LABEL[i]}
          </Chip>
        ))}
      </div>
      <div className="flex gap-2">
        <Input placeholder="โน้ต (ไม่บังคับ)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <Button type="submit" variant="primary">
          บันทึก
        </Button>
      </div>
    </form>
  )
}

function WorkoutLog({ list }: { list: Workout[] }) {
  const toast = useToast()
  if (list.length === 0) return <p className="py-4 text-center text-sm text-muted">ยังไม่มีบันทึกในสัปดาห์นี้</p>
  const sorted = [...list].sort((a, b) => (b.date + (b.time ?? '')).localeCompare(a.date + (a.time ?? '')))
  return (
    <ul className="divide-y divide-border/70">
      {sorted.map((w) => (
        <li key={w.id} className="group flex items-center gap-3 py-2.5">
          <span className="w-16 shrink-0 text-xs text-muted">
            {formatDate(w.date, 'weekday')} {formatDate(w.date, 'short')}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm">
              {w.type} <span className="text-xs text-muted">· {INTENSITY_LABEL[w.intensity]}</span>
            </span>
            {w.notes && <span className="block truncate text-xs text-muted">{w.notes}</span>}
          </span>
          <span className="shrink-0 text-right text-xs text-muted tabular-nums">
            {w.time && <span className="block">{w.time}</span>}
            {w.minutes} นาที{w.distanceKm ? ` · ${w.distanceKm} กม.` : ''}
          </span>
          <button
            onClick={() => deleteWorkout(w.id).then(() => toast.success('ลบแล้ว', { label: 'เลิกทำ', onClick: () => void db.workouts.put(w) }), toast.error)}
            className="text-muted opacity-0 group-hover:opacity-100 focus:opacity-100"
            aria-label={`ลบ ${w.type}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function TrainingCalendar({ month, workouts, today, weekStartsOn }: { month: LocalDate; workouts: Workout[]; today: LocalDate; weekStartsOn: 0 | 1 }) {
  const start = startOfWeek(month, weekStartsOn)
  const days = eachDay(start, addDays(start, 41))
  const byDay = new Map<string, number>()
  for (const w of workouts) byDay.set(w.date, (byDay.get(w.date) ?? 0) + w.minutes)
  return (
    <div className="rounded-2xl bg-fg p-4 text-bg">
      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] opacity-60">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i}>{weekdayShort((i + weekStartsOn) % 7)}</span>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1.5">
        {days.map((d) => {
          const m = byDay.get(d) ?? 0
          const inMonth = d.slice(0, 7) === month.slice(0, 7)
          return (
            <span
              key={d}
              title={m ? `${m} นาที` : undefined}
              className={cn(
                'grid aspect-square place-items-center rounded-full text-xs tabular-nums',
                !inMonth && 'opacity-25',
                d === today && 'ring-2 ring-bg/70',
                m ? 'font-semibold text-white' : 'bg-bg/10',
              )}
              style={m ? { background: STONE[0] } : undefined}
            >
              {Number(d.slice(8))}
            </span>
          )
        })}
      </div>
    </div>
  )
}
