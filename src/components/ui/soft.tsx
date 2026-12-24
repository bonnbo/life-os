/** Soft, rounded "routine tracker" building blocks shared by Today / Work / Self-care / Fitness / Groceries. */
import type { ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { burstFrom, haptic } from '@/lib/celebrate'

/** Warm "stone" palette: green, pink, orange, sand. */
export const STONE = ['#7fae86', '#e89aa0', '#ef8a3c', '#d8cbb8'] as const

export const softCard = 'rounded-[28px] bg-surface/90 shadow-card ring-1 ring-border/60'
/** add to clickable cards: gentle lift on hover */
export const lift = 'transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-pop'

export function SoftHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Panel({
  title,
  count,
  onAdd,
  addLabel,
  children,
  action,
  className,
}: {
  title: ReactNode
  count?: string
  onAdd?: () => void
  addLabel?: string
  children: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <section className={cn(softCard, 'animate-rise p-5', className)}>
      <header className="mb-3 flex items-center gap-2">
        <h2 className="flex-1 font-semibold">{title}</h2>
        {count && <span className="text-xs text-muted tabular-nums">{count}</span>}
        {action}
        {onAdd && (
          <button onClick={onAdd} className="grid h-7 w-7 place-items-center rounded-full bg-fg text-bg transition-transform hover:rotate-90 hover:scale-110 active:scale-90" aria-label={addLabel ?? 'เพิ่ม'}>
            <Plus className="h-4 w-4" />
          </button>
        )}
      </header>
      {children}
    </section>
  )
}

export function Tick({ done, onClick, label }: { done: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        if (!done) burstFrom(e.currentTarget)
        else haptic()
        onClick()
      }}
      aria-pressed={done}
      aria-label={label}
      className={cn(
        'grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition-all duration-200 active:scale-90',
        done ? 'border-[#7fae86] bg-[#7fae86] text-white shadow-[0_0_0_4px_rgb(127_174_134/0.18)]' : 'border-border-strong hover:scale-110 hover:border-[#7fae86]',
      )}
    >
      {done && <Check className="animate-tick h-3.5 w-3.5" strokeWidth={3} />}
    </button>
  )
}

export const pill = 'inline-flex h-8 items-center justify-center rounded-full bg-surface px-3 text-xs shadow-card ring-1 ring-border/60 hover:bg-surface-2'

/** ‹ label › stepper used for day / week / month navigation. */
export function Stepper({ label, onPrev, onNext, onReset, resetLabel }: { label: ReactNode; onPrev: () => void; onNext: () => void; onReset?: () => void; resetLabel?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button className={cn(pill, 'w-8 px-0')} onClick={onPrev} aria-label="ก่อนหน้า">
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="text-sm font-medium">{label}</span>
      <button className={cn(pill, 'w-8 px-0')} onClick={onNext} aria-label="ถัดไป">
        <ChevronRight className="h-4 w-4" />
      </button>
      {onReset && (
        <button className={pill} onClick={onReset}>
          {resetLabel ?? 'วันนี้'}
        </button>
      )}
    </div>
  )
}

/** Chip toggle (priority, type presets …). */
export function Chip({ active, onClick, children, color }: { active: boolean; onClick: () => void; children: ReactNode; color?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs transition-all active:scale-95',
        active ? 'bg-fg text-bg' : 'bg-surface-2 text-fg-2 hover:bg-surface-3',
      )}
    >
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  )
}

/** Bar with % (category cards). */
export function SoftBar({ value, color }: { value: number; color: string }) {
  const v = Math.max(0, Math.min(1, value || 0))
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${v * 100}%`, background: `linear-gradient(90deg, ${color}cc, ${color})` }} />
    </div>
  )
}
