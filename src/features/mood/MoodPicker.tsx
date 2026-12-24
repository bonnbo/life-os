import { useState } from 'react'
import { useToast } from '@/components/feedback'
import { burstFrom, haptic } from '@/lib/celebrate'
import { cn } from '@/lib/utils'
import { upsertHealthLog } from '@/services/health'
import { MOODS, moodOf } from './mood'

/** Row of 5 emoji – tap to set the day's mood (tap again to clear). Optional one-line note. */
export function MoodPicker({
  date,
  mood,
  note,
  compact,
  withNote = true,
  onPicked,
}: {
  date: string
  mood: number | null | undefined
  note?: string
  compact?: boolean
  withNote?: boolean
  onPicked?: () => void
}) {
  const toast = useToast()
  const [draft, setDraft] = useState<string | null>(null)
  const current = moodOf(mood)

  async function pick(v: number, el: HTMLElement) {
    const next = mood === v ? null : v
    try {
      await upsertHealthLog(date, { mood: next })
      if (next && next >= 4) burstFrom(el)
      else haptic()
      onPicked?.()
    } catch (e) {
      toast.error(e)
    }
  }

  async function saveNote() {
    if (draft == null || draft === (note ?? '')) return setDraft(null)
    try {
      await upsertHealthLog(date, { moodNote: draft })
    } catch (e) {
      toast.error(e)
    }
    setDraft(null)
  }

  return (
    <div>
      <div className={cn('flex items-center', compact ? 'gap-1' : 'gap-1.5 sm:gap-2')} role="radiogroup" aria-label="อารมณ์วันนี้">
        {MOODS.map((m) => {
          const active = mood === m.value
          return (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={m.label}
              title={m.label}
              onClick={(e) => void pick(m.value, e.currentTarget)}
              className={cn(
                'grid place-items-center rounded-full transition-all duration-300 active:scale-90',
                compact ? 'h-9 w-9 text-xl' : 'h-11 w-11 text-2xl sm:h-12 sm:w-12 sm:text-[28px]',
                active ? 'scale-110 shadow-pop' : 'opacity-60 grayscale-[0.4] hover:scale-110 hover:opacity-100 hover:grayscale-0',
                mood != null && !active && 'opacity-40',
              )}
              style={active ? { background: `${m.color}33`, boxShadow: `0 0 0 2px ${m.color}` } : undefined}
            >
              <span className={cn(active && 'animate-tick')}>{m.emoji}</span>
            </button>
          )
        })}
        {current && !compact && <span className="ml-1 text-sm font-medium text-fg-2">{current.label}</span>}
      </div>
      {withNote && current && (
        <input
          value={draft ?? note ?? ''}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void saveNote()}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          maxLength={200}
          placeholder="เพราะอะไร? (ไม่ต้องใส่ก็ได้)"
          aria-label="บันทึกสั้น ๆ เรื่องอารมณ์"
          className="animate-fade-in mt-2 h-8 w-full max-w-sm rounded-full border border-border bg-surface/70 px-3 text-xs outline-none placeholder:text-muted focus:border-border-strong"
        />
      )}
    </div>
  )
}
