/**
 * Touch gestures for list rows:
 *  - swipe right → `start` action (e.g. mark done)
 *  - swipe left  → `end[0]` (short swipe, e.g. tomorrow) / `end[1]` (long swipe, e.g. delete)
 *  - long-press (or right-click) → onLongPress
 * Mouse users keep the normal buttons; only touch / pen pointers swipe.
 */
import { useRef, useState, type ReactNode } from 'react'
import { haptic } from '@/lib/celebrate'
import { cn } from '@/lib/utils'

export interface SwipeAction {
  label: string
  icon: ReactNode
  /** background colour (CSS value) */
  color: string
  run: () => void
  /** slide the row out before running (for deletes) */
  dismiss?: boolean
}

/** The click that follows lifting the finger would land on whatever the long-press opened
 *  (e.g. a dialog backdrop) and close it – swallow it once, and focus the dialog's main field. */
function swallowNextClick() {
  const stop = (e: Event) => {
    e.preventDefault()
    e.stopPropagation()
    cleanup()
    // still inside a user gesture: focusing here lets phones open the keyboard
    const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]')
    dialogs[dialogs.length - 1]?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }
  const cleanup = () => {
    document.removeEventListener('click', stop, true)
    window.clearTimeout(t)
  }
  document.addEventListener('click', stop, true)
  const t = window.setTimeout(cleanup, 1500)
}

const SHORT = 72
const LONG = 170

export function SwipeRow({
  start,
  end = [],
  onLongPress,
  children,
  className,
}: {
  start?: SwipeAction
  end?: SwipeAction[]
  onLongPress?: () => void
  children: ReactNode
  className?: string
}) {
  const [dx, setDx] = useState(0)
  const [anim, setAnim] = useState(false)
  const g = useRef<{ x: number; y: number; id: number; mode: 'idle' | 'swipe' | 'scroll'; timer: number | null; long: boolean; crossed: number } | null>(null)
  const suppressClick = useRef(false)

  const pick = (d: number): SwipeAction | undefined => {
    if (d >= SHORT) return start
    if (d <= -LONG && end[1]) return end[1]
    if (d <= -SHORT) return end[0]
    return undefined
  }

  const reset = () => {
    setAnim(true)
    setDx(0)
  }

  function onPointerDown(e: React.PointerEvent) {
    suppressClick.current = false
    if (e.pointerType === 'mouse') return
    const timer = onLongPress
      ? window.setTimeout(() => {
          if (!g.current || g.current.mode !== 'idle') return
          g.current.long = true
          suppressClick.current = true
          swallowNextClick()
          haptic(20)
          onLongPress()
        }, 520)
      : null
    g.current = { x: e.clientX, y: e.clientY, id: e.pointerId, mode: 'idle', timer, long: false, crossed: 0 }
    setAnim(false)
  }

  function onPointerMove(e: React.PointerEvent) {
    const s = g.current
    if (!s || s.id !== e.pointerId || s.long) return
    const mx = e.clientX - s.x
    const my = e.clientY - s.y
    if (s.mode === 'idle') {
      if (Math.abs(mx) < 10 && Math.abs(my) < 10) return
      if (s.timer) window.clearTimeout(s.timer)
      if (Math.abs(mx) > Math.abs(my) * 1.3 && (start || end.length)) {
        s.mode = 'swipe'
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      } else {
        s.mode = 'scroll'
        return
      }
    }
    if (s.mode !== 'swipe') return
    let d = mx
    if (d > 0 && !start) d = 0
    if (d < 0 && !end.length) d = 0
    // resistance past the last threshold
    const lim = d > 0 ? SHORT * 1.6 : end[1] ? LONG * 1.3 : SHORT * 1.6
    if (Math.abs(d) > lim) d = Math.sign(d) * (lim + (Math.abs(d) - lim) * 0.25)
    const level = d >= SHORT ? 1 : d <= -LONG && end[1] ? -2 : d <= -SHORT ? -1 : 0
    if (level !== s.crossed) {
      if (level !== 0) haptic(8)
      s.crossed = level
    }
    setDx(d)
  }

  function onPointerUp(e: React.PointerEvent) {
    const s = g.current
    if (!s || s.id !== e.pointerId) return
    if (s.timer) window.clearTimeout(s.timer)
    g.current = null
    if (s.mode !== 'swipe') return
    suppressClick.current = true
    const action = pick(dx)
    if (!action) return reset()
    if (action.dismiss) {
      setAnim(true)
      setDx(dx > 0 ? window.innerWidth : -window.innerWidth)
      window.setTimeout(() => {
        action.run()
        setAnim(false)
        setDx(0)
      }, 180)
    } else {
      action.run()
      reset()
    }
  }

  const active = pick(dx)
  const side = dx > 0 ? start : dx < 0 ? (active ?? end[0]) : undefined

  return (
    <div className={cn('relative overflow-hidden', className)}>
      {side && (
        <div
          aria-hidden
          className={cn('absolute inset-0 flex items-center px-5 text-sm font-medium text-white transition-colors', dx > 0 ? 'justify-start' : 'justify-end')}
          style={{ background: active ? side.color : 'var(--surface-3)', color: active ? '#fff' : 'var(--muted)' }}
        >
          <span className={cn('inline-flex items-center gap-1.5 transition-transform', active && 'scale-110')}>
            {side.icon}
            {side.label}
          </span>
        </div>
      )}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(e) => {
          if (g.current?.timer) window.clearTimeout(g.current.timer)
          g.current = null
          onPointerUp(e)
          reset()
        }}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            suppressClick.current = false
            e.preventDefault()
            e.stopPropagation()
          }
        }}
        onContextMenu={
          onLongPress
            ? (e) => {
                e.preventDefault()
                if (!suppressClick.current) onLongPress()
              }
            : undefined
        }
        className={cn('relative bg-surface [-webkit-touch-callout:none] [touch-action:pan-y]', anim && 'transition-transform duration-200 ease-out', dx !== 0 && 'select-none')}
        style={{ transform: dx ? `translate3d(${dx}px,0,0)` : undefined }}
      >
        {children}
      </div>
    </div>
  )
}
