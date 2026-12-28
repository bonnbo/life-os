/** The garden plot: sky that warms up with today's progress, and everything unlocked so far. */
import { cn } from '@/lib/utils'
import type { GardenItem } from './garden'

const mix = (a: string, b: string, t: number) => {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const ch = (s: number) => Math.round(((pa >> s) & 255) + (((pb >> s) & 255) - ((pa >> s) & 255)) * t)
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`
}

export function GardenScene({ items, next, warmth, className, compact }: { items: GardenItem[]; next?: GardenItem | null; warmth: number; className?: string; compact?: boolean }) {
  const w = warmth
  // night → soft morning → golden afternoon
  const tri = (a: string, b: string, c: string) => (w < 0.5 ? mix(a, b, w * 2) : mix(b, c, (w - 0.5) * 2))
  const skyTop = tri('#28335a', '#9fc4ec', '#ffc98f')
  const skyBottom = tri('#55608f', '#f6d9e4', '#fff0d2')
  const sunY = 42 - w * 30
  const night = 1 - Math.min(1, w * 1.6)
  return (
    <div className={cn('relative isolate overflow-hidden', className)} style={{ containerType: 'inline-size', background: `linear-gradient(180deg, ${skyTop}, ${skyBottom} 70%)` }}>
      {/* stars + moon at night */}
      <div aria-hidden className="absolute inset-0 transition-opacity duration-1000" style={{ opacity: night }}>
        {STARS.map(([x, y, s], i) => (
          <span key={i} className="twinkle absolute rounded-full bg-white" style={{ left: `${x}%`, top: `${y}%`, width: s, height: s, animationDelay: `${-i * 0.7}s` }} />
        ))}
        <span className="absolute right-[12%] top-[10%] h-[7cqw] w-[7cqw] rounded-full bg-[#fdf3d0] shadow-[0_0_30px_10px_rgba(253,243,208,0.25)]" />
      </div>
      {/* sun rises with warmth */}
      <span
        aria-hidden
        className="absolute left-[14%] h-[10cqw] w-[10cqw] rounded-full transition-all duration-1000"
        style={{ top: `${sunY}%`, opacity: Math.min(1, w * 1.8), background: 'radial-gradient(circle, #fff6c9 0%, #ffd36b 45%, #ffb347 70%)', boxShadow: `0 0 ${20 + w * 50}px ${8 + w * 20}px rgba(255,190,90,${0.25 + w * 0.35})` }}
      />
      {/* clouds */}
      {!compact && (
        <>
          <Cloud className="drift left-[30%] top-[10%] w-[16cqw]" />
          <Cloud className="drift left-[62%] top-[22%] w-[11cqw] opacity-80" style={{ animationDelay: '-14s' }} />
        </>
      )}

      {/* the plot */}
      <svg viewBox="0 0 100 62.5" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <linearGradient id="g-grass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={tri('#4a6b58', '#9fd08a', '#b4de8c')} />
            <stop offset="1" stopColor={tri('#39574a', '#76b868', '#86c46a')} />
          </linearGradient>
          <linearGradient id="g-soil" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={tri('#5a4636', '#c0906a', '#cf9a6a')} />
            <stop offset="1" stopColor={tri('#3b2e25', '#946a4c', '#a1704b')} />
          </linearGradient>
        </defs>
        <ellipse cx="50" cy="50" rx="47" ry="11" fill="url(#g-soil)" />
        <rect x="3" y="40" width="94" height="10" fill="url(#g-soil)" />
        <ellipse cx="50" cy="40" rx="47" ry="13" fill="url(#g-grass)" />
        <ellipse cx="44" cy="37" rx="30" ry="6" fill="#fff" opacity={0.08 + w * 0.08} />
        {/* stepping stones */}
        {[
          [47, 46],
          [52, 49],
          [46, 51.5],
        ].map(([x, y], i) => (
          <ellipse key={i} cx={x} cy={y} rx="2.4" ry="0.9" fill={tri('#6d6a63', '#e6ddd0', '#f3e7d2')} opacity="0.9" />
        ))}
      </svg>

      {/* items */}
      {items.map((it) => (
        <span
          key={it.key}
          className="absolute -translate-x-1/2 -translate-y-full select-none leading-none"
          style={{ left: `${it.x}%`, top: `${it.y}%`, fontSize: `${it.size}cqw`, zIndex: Math.round(it.y), filter: `saturate(${0.55 + w * 0.45}) brightness(${0.72 + w * 0.28})`, transition: 'filter 1s' }}
          title={it.name}
        >
          <span className={cn('garden-item block drop-shadow-[0_3px_2px_rgba(0,0,0,0.18)]', MOVERS.has(it.key) ? 'flutter' : 'bob', it.key === 'rainbow' && 'opacity-80')} style={{ animationDelay: `${-(it.level * 0.9)}s` }}>
            {it.emoji}
          </span>
        </span>
      ))}
      {next && !compact && (
        <span className="absolute grid -translate-x-1/2 -translate-y-full place-items-center rounded-full border-2 border-dashed border-white/70 bg-white/20 text-white/90 backdrop-blur-[1px]" style={{ zIndex: Math.round(next.y), left: `${next.x}%`, top: `${next.y}%`, width: `${Math.max(5, next.size * 0.9)}cqw`, height: `${Math.max(5, next.size * 0.9)}cqw`, fontSize: '2.4cqw' }} title={`ปลดล็อกที่ Lv.${next.level}`}>
          ?
        </span>
      )}

      {/* fireflies when the day is fully warm */}
      {w >= 1 &&
        SPARKS.map(([x, y], i) => (
          <span key={i} aria-hidden className="spark absolute h-1.5 w-1.5 rounded-full bg-[#fff3b0] shadow-[0_0_8px_3px_rgba(255,236,150,0.8)]" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${-i * 0.6}s` }} />
        ))}
    </div>
  )
}

const MOVERS = new Set(['butterfly', 'bee', 'bird', 'balloon'])

const STARS: [number, number, number][] = [
  [8, 8, 2],
  [20, 18, 1.5],
  [33, 6, 2],
  [45, 14, 1.5],
  [57, 5, 2],
  [70, 16, 1.5],
  [80, 30, 2],
  [92, 9, 1.5],
  [26, 30, 1.5],
  [64, 32, 1.5],
]
const SPARKS: [number, number][] = [
  [20, 45],
  [35, 38],
  [58, 30],
  [72, 48],
  [86, 36],
  [44, 56],
  [12, 58],
]

function Cloud({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 60 24" className={cn('absolute', className)} style={style} aria-hidden>
      <path d="M10 22 Q2 22 3 15 Q4 9 11 10 Q13 2 22 3 Q30 0 34 8 Q42 4 47 10 Q57 10 57 17 Q57 22 50 22 Z" fill="#fff" opacity="0.75" />
    </svg>
  )
}
