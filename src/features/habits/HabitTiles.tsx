/** Colourful habit tiles that light up when done, plus a water glass that fills one pour at a time. */
import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Droplets, Minus } from 'lucide-react'
import { db } from '@/db/db'
import type { Habit } from '@/domain/schemas'
import { useDialogs } from '@/app/DialogProvider'
import { useToast } from '@/components/feedback'
import { Panel } from '@/components/ui/soft'
import { habitCount, habitStreak, isHabitDone, isHabitScheduled, logIndex } from '@/lib/analytics'
import { burstFrom, haptic } from '@/lib/celebrate'
import { addDays, type LocalDate } from '@/lib/date'
import { cn } from '@/lib/utils'
import { checkInHabit, setHabitCount } from '@/services/habits'

/** Water-ish habit: counts glasses/bottles of water. */
function isWaterHabit(h: Pick<Habit, 'name' | 'unit' | 'target'>) {
  return h.target > 1 && /น้ำ|water|แก้ว|glass|ขวด/i.test(`${h.name} ${h.unit}`) && !/น้ำหนัก|weight/i.test(h.name)
}

export function HabitTiles({ habits, date }: { habits: Habit[]; date: LocalDate }) {
  const dialogs = useDialogs()
  const toast = useToast()
  // a longer window so streaks are real
  const logs = useLiveQuery(() => db.habitLogs.where('date').between(addDays(date, -180), date, true, true).toArray(), [date])
  const idx = useMemo(() => logIndex(logs ?? []), [logs])
  const todays = habits.filter((h) => isHabitScheduled(h, date))
  const water = todays.filter(isWaterHabit)
  const tiles = todays.filter((h) => !isWaterHabit(h))
  const done = todays.filter((h) => isHabitDone(h, idx, date)).length

  const check = async (h: Habit, el: Element | null) => {
    try {
      const was = isHabitDone(h, idx, date)
      const next = await checkInHabit(h, date)
      haptic()
      if (!was && next >= h.target) burstFrom(el)
    } catch (e) {
      toast.error(e)
    }
  }
  const pour = async (h: Habit, el: Element | null) => {
    const n = habitCount(idx, h.id, date) + 1
    try {
      await setHabitCount(h.id, date, n)
      haptic()
      if (n === h.target) burstFrom(el)
    } catch (e) {
      toast.error(e)
    }
  }
  const less = (h: Habit) => setHabitCount(h.id, date, Math.max(0, habitCount(idx, h.id, date) - 1)).catch(toast.error)

  return (
    <Panel title="นิสัยประจำวัน" count={`${done}/${todays.length} เสร็จ`} onAdd={() => dialogs.openHabit()} addLabel="เพิ่มนิสัย">
      {todays.length === 0 && (
        <button onClick={() => dialogs.openHabit()} className="w-full rounded-2xl border-2 border-dashed border-border-strong/70 py-8 text-center text-sm text-muted hover:text-fg">
          + เพิ่มนิสัยแรก เช่น “ดื่มน้ำ 8 แก้ว” หรือ “เดิน 30 นาที”
        </button>
      )}
      {tiles.length > 0 && <p className="mb-2 text-xs text-muted">แตะเพื่อจุดไฟให้นิสัยที่ทำแล้ว ✨</p>}
      <div className="grid grid-cols-2 gap-2">
        {tiles.map((h) => {
          const n = habitCount(idx, h.id, date)
          const lit = n >= h.target
          const streak = logs ? habitStreak(h, idx, date).current : 0
          return (
            <div key={h.id} className="relative">
              <button
                type="button"
                onClick={(e) => check(h, e.currentTarget)}
                aria-pressed={lit}
                aria-label={`${h.name}${lit ? ' (ทำแล้ว)' : ''}`}
                className={cn(
                  'group relative flex h-full min-h-[104px] w-full flex-col justify-between overflow-hidden rounded-2xl p-3 text-left transition-all duration-300 active:scale-95',
                  lit ? 'text-white shadow-pop' : 'bg-surface-2/80 ring-1 ring-border/70 hover:-translate-y-0.5 hover:shadow-card',
                )}
                style={lit ? { background: `linear-gradient(150deg, ${h.color}, ${shade(h.color, -0.18)})`, boxShadow: `0 10px 24px -10px ${h.color}` } : undefined}
              >
                {lit && <span aria-hidden className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-white/25 blur-xl" />}
                <div className="flex items-start justify-between">
                  <span
                    className={cn(
                      'grid h-6 w-6 place-items-center rounded-full transition-all',
                      lit ? 'animate-tick bg-white/90 text-fg' : 'border-2 border-dashed border-border-strong group-hover:border-fg/40',
                    )}
                    style={lit ? { color: h.color } : undefined}
                  >
                    {lit && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </span>
                  {streak > 0 && (
                    <span className={cn('rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums', lit ? 'bg-white/25' : 'bg-surface text-fg-2')}>🔥 {streak}</span>
                  )}
                </div>
                <span className={cn('mt-2 text-2xl leading-none transition-transform duration-300', lit ? 'scale-110' : 'opacity-60 grayscale group-hover:opacity-90 group-hover:grayscale-0')}>{h.icon}</span>
                <span className="mt-1.5 block">
                  <span className="block truncate text-sm font-semibold">{h.name}</span>
                  <span className={cn('block text-[11px]', lit ? 'text-white/85' : 'text-muted')}>
                    {h.target > 1 ? `${n} / ${h.target} ${h.unit}` : lit ? (h.isAvoid ? 'เลี่ยงได้แล้ว 👏' : 'ทำแล้ว') : 'แตะเมื่อทำเสร็จ'}
                  </span>
                </span>
                {h.target > 1 && (
                  <span aria-hidden className={cn('absolute inset-x-3 bottom-1.5 h-1 overflow-hidden rounded-full', lit ? 'bg-white/30' : 'bg-surface-3')}>
                    <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(1, n / h.target) * 100}%`, background: lit ? '#fff' : h.color }} />
                  </span>
                )}
              </button>
              {h.target > 1 && n > 0 && (
                <button onClick={() => less(h)} className={cn('absolute bottom-3 right-2 grid h-6 w-6 place-items-center rounded-full', lit ? 'bg-white/25 text-white' : 'bg-surface text-muted')} aria-label={`ลด ${h.name} 1 ครั้ง`}>
                  <Minus className="h-3 w-3" />
                </button>
              )}
            </div>
          )
        })}
      </div>
      {water.map((h) => (
        <WaterGlass key={h.id} habit={h} count={habitCount(idx, h.id, date)} onPour={(el) => pour(h, el)} onLess={() => less(h)} />
      ))}
    </Panel>
  )
}

function WaterGlass({ habit, count, onPour, onLess }: { habit: Habit; count: number; onPour: (el: Element | null) => void; onLess: () => void }) {
  const level = Math.min(1, count / habit.target)
  const full = count >= habit.target
  // glass interior spans y 18..112 in the SVG
  const top = 112 - level * 92
  return (
    <div className="mt-3 overflow-hidden rounded-2xl bg-gradient-to-b from-[#e7f2fb] to-[#cfe5f5] p-4 text-[#21445f] dark:from-[#1d3243] dark:to-[#15283a] dark:text-[#cfe5f5]">
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold">
          {habit.icon} {habit.name}
        </span>
        <span className="text-xs font-semibold tabular-nums">
          {count} จาก {habit.target} {habit.unit || 'แก้ว'}
        </span>
      </div>
      <div className="mt-2 flex items-end gap-4">
        <svg viewBox="0 0 100 124" className="h-28 w-20 shrink-0 sm:h-32 sm:w-24" role="img" aria-label={`น้ำ ${count} จาก ${habit.target}`}
          >
          <defs>
            <clipPath id={`glass-${habit.id}`}>
              <path d="M18 14 L82 14 L74 114 Q73 118 69 118 L31 118 Q27 118 26 114 Z" />
            </clipPath>
            <linearGradient id={`water-${habit.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#8cc8f0" />
              <stop offset="1" stopColor="#3f8fd0" />
            </linearGradient>
          </defs>
          <g clipPath={`url(#glass-${habit.id})`}>
            <rect x="0" y="0" width="100" height="124" fill="#ffffff" opacity="0.45" />
            <g style={{ transform: `translateY(${top}px)`, transition: 'transform 0.9s cubic-bezier(0.3, 1.3, 0.5, 1)' }}>
              <path className="water-wave" d="M-40 0 Q -27 -6 -15 0 T 10 0 T 35 0 T 60 0 T 85 0 T 110 0 T 135 0 V 130 H -40 Z" fill={`url(#water-${habit.id})`} />
              {count > 0 && (
                <>
                  <circle cx="40" cy="30" r="2.5" fill="#fff" opacity="0.6" className="bubble" />
                  <circle cx="58" cy="50" r="1.8" fill="#fff" opacity="0.5" className="bubble" style={{ animationDelay: '-1.2s' }} />
                  <circle cx="48" cy="70" r="2" fill="#fff" opacity="0.5" className="bubble" style={{ animationDelay: '-2.1s' }} />
                </>
              )}
            </g>
          </g>
          <path d="M18 14 L82 14 L74 114 Q73 118 69 118 L31 118 Q27 118 26 114 Z" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M26 22 L31 104" stroke="#fff" strokeOpacity="0.7" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <div className="min-w-0 flex-1 pb-1">
          <p className="text-xs opacity-80">{full ? 'ครบแล้ว ร่างกายสดชื่นแน่นอน 💙' : `อีก ${habit.target - count} ${habit.unit || 'แก้ว'} ก็ครบแล้ว`}</p>
          <div className="mt-2 flex gap-1">
            {Array.from({ length: Math.min(habit.target, 12) }, (_, i) => (
              <span key={i} className={cn('h-2 flex-1 rounded-full transition-colors duration-500', i < count ? 'bg-[#3f8fd0]' : 'bg-white/70 dark:bg-white/15')} />
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button onClick={onLess} disabled={count === 0} className="grid h-10 w-10 place-items-center rounded-full bg-white/70 disabled:opacity-40 dark:bg-white/10" aria-label="ลดน้ำ 1 แก้ว">
              <Minus className="h-4 w-4" />
            </button>
            <button
              onClick={(e) => onPour(e.currentTarget)}
              aria-label={`เติมน้ำ 1 ${habit.unit || 'แก้ว'}`}
              className="flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#3f8fd0] px-3 text-sm font-semibold text-white shadow-card transition-transform active:scale-95"
            >
              <Droplets className="h-4 w-4" /> {full ? 'อีกแก้ว' : 'เติม 1 แก้ว'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Darken (negative) or lighten (positive) a #rrggbb colour. */
function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16)
  const f = (c: number) => Math.round(Math.max(0, Math.min(255, amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)))
  const r = f(n >> 16)
  const g = f((n >> 8) & 255)
  const b = f(n & 255)
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}
