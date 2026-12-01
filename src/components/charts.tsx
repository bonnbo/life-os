import { useEffect, useState, type ReactNode } from 'react'

/** Resolved chart colours (Recharts needs concrete values, not CSS vars). */
export interface ChartColors {
  s1: string
  s2: string
  s3: string
  accent: string
  grid: string
  muted: string
  fg: string
  surface: string
  success: string
  warning: string
}

function read(): ChartColors {
  const cs = getComputedStyle(document.documentElement)
  const v = (n: string) => cs.getPropertyValue(n).trim()
  return {
    s1: v('--series-1'),
    s2: v('--series-2'),
    s3: v('--series-3'),
    accent: v('--accent'),
    grid: v('--grid'),
    muted: v('--muted'),
    fg: v('--fg'),
    surface: v('--surface'),
    success: v('--success'),
    warning: v('--warning'),
  }
}

export function useChartColors(): ChartColors {
  const [c, setC] = useState<ChartColors>(read)
  useEffect(() => {
    const obs = new MutationObserver(() => setC(read()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return c
}

export const axisProps = (c: ChartColors) => ({
  stroke: c.grid,
  tick: { fill: c.muted, fontSize: 11 },
  tickLine: false,
  axisLine: false,
})

interface TooltipPayload {
  name?: string
  value?: number | string | null
  color?: string
  dataKey?: string | number
}

/** Tooltip in app styling. Text uses text inks; the swatch carries identity. */
export function ChartTooltip({
  active,
  payload,
  label,
  formatter,
  labelFormatter,
}: {
  active?: boolean
  payload?: TooltipPayload[]
  label?: string | number
  formatter?: (v: number | string | null | undefined, name: string) => ReactNode
  labelFormatter?: (l: string | number | undefined) => ReactNode
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop">
      <div className="mb-1 font-medium text-fg">{labelFormatter ? labelFormatter(label) : label}</div>
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-fg-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span>{p.name}</span>
          <span className="ml-auto pl-3 font-medium text-fg tabular-nums">
            {formatter ? formatter(p.value, String(p.name)) : (p.value ?? '–')}
          </span>
        </div>
      ))}
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-fg-2">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}
