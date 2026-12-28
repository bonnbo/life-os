/** Life Wheel – how is each part of life going, 0–10? Tap or drag to fill. */
import { useRef, useState } from 'react'
import { Save } from 'lucide-react'
import { useApp } from '@/app/AppProvider'
import { useToast } from '@/components/feedback'
import { softCard } from '@/components/ui/soft'
import type { LifeWheel } from '@/domain/schemas'
import { haptic } from '@/lib/celebrate'
import { formatDate } from '@/lib/date'
import { cn } from '@/lib/utils'
import { updateSettings } from '@/services/settings'
import { wheelAverage, wheelExtremes, previousSnapshot, saveSnapshot, TIPS } from './wheel'

const R = 92

export function WheelPage() {
  const { settings, today } = useApp()
  const toast = useToast()
  const wheel = settings.lifeWheel
  const [draft, setDraft] = useState<Record<string, number> | null>(null)
  const scores = draft ?? wheel.scores
  const prev = previousSnapshot(wheel, today)
  const avg = wheelAverage(wheel.areas, scores)
  const { low, high, unfilled } = wheelExtremes(wheel.areas, scores)

  const commit = async (next: Record<string, number>) => {
    try {
      await updateSettings({ lifeWheel: { ...wheel, scores: next } })
    } catch (e) {
      toast.error(e)
    } finally {
      setDraft(null)
    }
  }
  const snap = async () => {
    try {
      await updateSettings({ lifeWheel: saveSnapshot(wheel, today) })
      toast.success('บันทึกวงล้อรอบนี้แล้ว ครั้งหน้าจะเห็นเทียบกับวันนี้ 📌')
    } catch (e) {
      toast.error(e)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <section className={cn(softCard, 'animate-rise p-5 sm:p-7')}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-fg-2">Life Wheel 🎡</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">ชีวิตแต่ละด้านเป็นยังไงบ้าง?</h1>
            <p className="mt-1 text-sm text-muted">ให้คะแนน 0–10 · แตะหรือลากในวงล้อเพื่อเติมสี (ยิ่งไกลจากกลาง = คะแนนยิ่งสูง)</p>
          </div>
          <button onClick={snap} disabled={unfilled > 0} className="flex h-10 items-center gap-1.5 rounded-full bg-fg px-4 text-sm font-semibold text-bg disabled:opacity-40" title={unfilled ? 'ให้คะแนนให้ครบทุกด้านก่อน' : undefined}>
            <Save className="h-4 w-4" /> บันทึกรอบนี้
          </button>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <section className={cn(softCard, 'animate-rise p-4 sm:p-6')} style={{ '--i': 1 } as React.CSSProperties}>
          <Wheel wheel={wheel} scores={scores} prev={prev?.scores} avg={avg} onDraft={setDraft} onCommit={commit} />
          {prev && <p className="mt-2 text-center text-xs text-muted">เส้นประ = ตอนบันทึกเมื่อ {formatDate(prev.date, 'medium')}</p>}
        </section>

        <div className="space-y-4">
          <section className={cn(softCard, 'animate-rise p-5')} style={{ '--i': 2 } as React.CSSProperties}>
            {unfilled > 0 ? (
              <p className="text-sm text-fg-2">ยังเหลืออีก {unfilled} ด้านที่ยังไม่ได้ให้คะแนน ลองแตะในวงล้อดูนะ ✨</p>
            ) : (
              <>
                {low && (
                  <div className="rounded-2xl p-4" style={{ background: `${low.color}22` }}>
                    <p className="text-xs text-muted">ด้านที่ต้องการความใส่ใจที่สุด</p>
                    <p className="mt-0.5 text-lg font-semibold">
                      {low.icon} {low.label} · {scores[low.id]}/10
                    </p>
                    <p className="mt-1 text-sm text-fg-2">{TIPS[low.id] ?? 'ลองตั้งเป้าเล็ก ๆ สัปดาห์นี้สัก 1 อย่างสำหรับด้านนี้ดูนะ'}</p>
                  </div>
                )}
                {high && high.id !== low?.id && (
                  <p className="mt-3 text-sm text-fg-2">
                    จุดแข็งตอนนี้: <b>{high.icon} {high.label}</b> ({scores[high.id]}/10) 💪
                  </p>
                )}
              </>
            )}
          </section>

          <section className={cn(softCard, 'animate-rise p-5')} style={{ '--i': 3 } as React.CSSProperties}>
            <h2 className="mb-3 font-semibold">คะแนนแต่ละด้าน</h2>
            <ul className="space-y-2.5">
              {wheel.areas.map((a) => {
                const v = scores[a.id]
                const d = prev && v != null && prev.scores[a.id] != null ? v - prev.scores[a.id] : 0
                return (
                  <li key={a.id} className="flex items-center gap-3">
                    <span className="w-28 shrink-0 truncate text-sm">
                      {a.icon} {a.label}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={1}
                      value={v ?? 0}
                      aria-label={`คะแนน ${a.label}`}
                      onChange={(e) => setDraft({ ...scores, [a.id]: Number(e.target.value) })}
                      onPointerUp={() => draft && commit(draft)}
                      onKeyUp={() => draft && commit(draft)}
                      onBlur={() => draft && commit(draft)}
                      className="h-2 min-w-0 flex-1 cursor-pointer"
                      style={{ accentColor: a.color }}
                    />
                    <span className="w-8 text-right text-sm font-semibold tabular-nums">{v ?? '–'}</span>
                    <span className={cn('w-8 text-right text-xs tabular-nums', d > 0 ? 'text-success' : d < 0 ? 'text-danger' : 'text-muted')}>{d > 0 ? `+${d}` : d < 0 ? d : ''}</span>
                  </li>
                )
              })}
            </ul>
          </section>

          {wheel.history.length > 0 && (
            <section className={cn(softCard, 'animate-rise p-5')} style={{ '--i': 4 } as React.CSSProperties}>
              <h2 className="mb-2 font-semibold">ที่บันทึกไว้</h2>
              <ul className="space-y-1.5 text-sm">
                {[...wheel.history].reverse().slice(0, 8).map((h) => (
                  <li key={h.date} className="flex items-center justify-between rounded-xl bg-surface-2/70 px-3 py-2">
                    <span>{formatDate(h.date, 'medium')}</span>
                    <span className="font-semibold tabular-nums">{wheelAverage(wheel.areas, h.scores)?.toFixed(1) ?? '–'}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

function wedge(i: number, n: number, r: number) {
  const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / n
  const a1 = a0 + (2 * Math.PI) / n
  const p = (a: number) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`
  return `M 0 0 L ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)} Z`
}
function arc(i: number, n: number, r: number) {
  const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / n
  const a1 = a0 + (2 * Math.PI) / n
  const p = (a: number) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`
  return `M ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)}`
}

function Wheel({
  wheel,
  scores,
  prev,
  avg,
  onDraft,
  onCommit,
}: {
  wheel: LifeWheel
  scores: Record<string, number>
  prev?: Record<string, number>
  avg: number | null
  onDraft: (s: Record<string, number>) => void
  onCommit: (s: Record<string, number>) => void
}) {
  const svg = useRef<SVGSVGElement>(null)
  const live = useRef<Record<string, number> | null>(null)
  const n = wheel.areas.length

  const at = (e: React.PointerEvent) => {
    const box = svg.current!.getBoundingClientRect()
    const x = ((e.clientX - box.left) / box.width) * 240 - 120
    const y = ((e.clientY - box.top) / box.height) * 240 - 120
    const dist = Math.hypot(x, y)
    if (dist > R + 18) return null
    let ang = Math.atan2(y, x) + Math.PI / 2
    if (ang < 0) ang += 2 * Math.PI
    const i = Math.floor((ang / (2 * Math.PI)) * n) % n
    const v = Math.max(1, Math.min(10, Math.round((dist / R) * 10)))
    return { id: wheel.areas[i].id, v }
  }
  const apply = (e: React.PointerEvent) => {
    const hit = at(e)
    if (!hit) return
    const base = live.current ?? scores
    if (base[hit.id] === hit.v) return
    live.current = { ...base, [hit.id]: hit.v }
    haptic(6)
    onDraft(live.current)
  }

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[460px] select-none">
      <svg
        ref={svg}
        viewBox="-120 -120 240 240"
        className="h-full w-full touch-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          live.current = null
          apply(e)
        }}
        onPointerMove={(e) => e.buttons && apply(e)}
        onPointerUp={() => {
          if (live.current) onCommit(live.current)
          live.current = null
        }}
        role="img"
        aria-label={`วงล้อชีวิต คะแนนเฉลี่ย ${avg?.toFixed(1) ?? 'ยังไม่มี'}`}
      >
        {wheel.areas.map((a, i) => (
          <path key={`bg-${a.id}`} d={wedge(i, n, R)} fill={a.color} opacity={0.12} stroke="var(--surface)" strokeWidth={1.5} />
        ))}
        {[2, 4, 6, 8].map((s) => (
          <circle key={s} r={(R * s) / 10} fill="none" stroke="var(--border)" strokeWidth={0.5} strokeDasharray="1.5 2" />
        ))}
        {wheel.areas.map((a, i) => {
          const v = scores[a.id]
          return v ? <path key={a.id} d={wedge(i, n, (R * v) / 10)} fill={a.color} stroke="var(--surface)" strokeWidth={1.5} style={{ transition: 'd 0.25s ease-out' }} /> : null
        })}
        {prev &&
          wheel.areas.map((a, i) =>
            prev[a.id] ? <path key={`p-${a.id}`} d={arc(i, n, (R * prev[a.id]) / 10)} fill="none" stroke="var(--fg)" strokeOpacity={0.55} strokeWidth={1.4} strokeDasharray="3 2.5" /> : null,
          )}
        <circle r={20} fill="var(--fg)" />
        <text y={2} textAnchor="middle" dominantBaseline="middle" fill="var(--bg)" fontSize="15" fontWeight="700">
          {avg != null ? avg.toFixed(1) : '?'}
        </text>
      </svg>
      {/* labels */}
      {wheel.areas.map((a, i) => {
        const ang = -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / n
        const r = 108
        const x = 50 + (Math.cos(ang) * r * 100) / 240
        const y = 50 + (Math.sin(ang) * r * 100) / 240
        return (
          <span key={a.id} className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center leading-tight" style={{ left: `${x}%`, top: `${y}%` }}>
            <span className="text-base sm:text-lg">{a.icon}</span>
            <span className="max-w-[72px] text-[10px] font-medium text-fg-2 sm:text-xs">
              {a.label} {scores[a.id] != null && <b className="tabular-nums">{scores[a.id]}</b>}
            </span>
          </span>
        )
      })}
    </div>
  )
}
