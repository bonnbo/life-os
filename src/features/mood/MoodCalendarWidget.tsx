import { useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, Smile } from 'lucide-react'
import { db } from '@/db/db'
import { useApp } from '@/app/AppProvider'
import { Card, CardHeader, CardSkeleton } from '@/components/ui/primitives'
import { addMonths, dayOfWeek, eachDay, endOfMonth, formatDate, formatMonth, startOfMonth, weekdayShort } from '@/lib/date'
import { cn } from '@/lib/utils'
import { MOODS, moodOf, moodStats } from './mood'
import { MoodPicker } from './MoodPicker'

/** Dashboard widget: month calendar with an emoji per day + quick mood picker for the chosen day. */
export function MoodCalendarWidget() {
  const { today, settings } = useApp()
  const [month, setMonth] = useState(() => startOfMonth(today))
  const [selected, setSelected] = useState(today)
  const from = startOfMonth(month)
  const to = endOfMonth(month)
  const logs = useLiveQuery(() => db.healthLogs.where('date').between(from, to, true, true).toArray(), [from, to])
  const selLog = useLiveQuery(() => db.healthLogs.where('date').equals(selected).first(), [selected])

  const days = eachDay(from, to)
  const lead = (dayOfWeek(from) - settings.weekStartsOn + 7) % 7
  const byDate = new Map(logs?.map((l) => [l.date, l]))
  const stats = moodStats(logs ?? [])
  const avgMood = stats.avg != null ? moodOf(Math.round(stats.avg)) : undefined
  const weekdays = Array.from({ length: 7 }, (_, i) => weekdayShort((i + settings.weekStartsOn) % 7))

  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title="Mood Calendar"
        icon={<Smile className="h-4 w-4" />}
        action={
          <span className="flex items-center gap-0.5">
            <button className="grid h-7 w-7 place-items-center rounded-full hover:bg-surface-2" onClick={() => setMonth(addMonths(month, -1))} aria-label="เดือนก่อน">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[88px] text-center text-xs font-medium">{formatMonth(month)}</span>
            <button className="grid h-7 w-7 place-items-center rounded-full hover:bg-surface-2" onClick={() => setMonth(addMonths(month, 1))} aria-label="เดือนถัดไป">
              <ChevronRight className="h-4 w-4" />
            </button>
            <Link to="/mood" className="ml-1 rounded-full px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-fg">
              เปิดเต็ม →
            </Link>
          </span>
        }
      />
      <div className="flex flex-1 flex-col px-5 pb-5">
        {!logs ? (
          <CardSkeleton rows={4} />
        ) : (
          <>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted">
              {weekdays.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {Array.from({ length: lead }, (_, i) => (
                <span key={`x${i}`} />
              ))}
              {days.map((d) => {
                const m = moodOf(byDate.get(d)?.mood)
                const future = d > today
                const isSel = d === selected
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={future}
                    onClick={() => setSelected(d)}
                    aria-pressed={isSel}
                    aria-label={`${formatDate(d, 'medium')}${m ? ` – ${m.label}` : ''}`}
                    className={cn(
                      'relative grid aspect-square place-items-center rounded-xl text-[11px] transition-all duration-200 active:scale-90 disabled:opacity-30',
                      m ? '' : 'bg-surface-2/70 text-muted',
                      !future && 'hover:scale-105',
                      isSel && 'ring-2 ring-fg',
                      d === today && !isSel && 'ring-1 ring-fg/40',
                    )}
                    style={m ? { background: `${m.color}2b` } : undefined}
                  >
                    {m ? <span className="text-lg leading-none sm:text-xl">{m.emoji}</span> : Number(d.slice(8))}
                    {m && <span className="absolute right-1 top-0.5 text-[8px] text-muted tabular-nums">{Number(d.slice(8))}</span>}
                  </button>
                )
              })}
            </div>

            <div className="mt-4 rounded-2xl bg-surface-2/70 p-3">
              <p className="mb-2 text-xs text-muted">
                {selected === today ? 'วันนี้รู้สึกยังไง?' : `${formatDate(selected, 'medium')} รู้สึกยังไง?`}
              </p>
              <MoodPicker key={selected} date={selected} mood={selLog?.mood} note={selLog?.moodNote} compact />
            </div>

            <div className="mt-3 flex items-center gap-3 text-xs">
              {avgMood ? (
                <>
                  <span className="text-2xl">{avgMood.emoji}</span>
                  <span className="flex-1 text-muted">
                    เฉลี่ยเดือนนี้ <b className="text-fg">{avgMood.label}</b> · บันทึก {stats.count} วัน
                  </span>
                </>
              ) : (
                <span className="text-muted">ยังไม่มีบันทึกอารมณ์เดือนนี้</span>
              )}
            </div>
            {stats.count > 0 && (
              <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                {MOODS.map((m) => {
                  const n = stats.freq.get(m.value) ?? 0
                  return n ? <span key={m.value} style={{ width: `${(n / stats.count) * 100}%`, background: m.color }} title={`${m.label} ${n} วัน`} /> : null
                })}
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  )
}
