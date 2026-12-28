/** Small garden card for Today: level, today's warmth, link to the full garden. */
import { Link } from 'react-router'
import { softCard } from '@/components/ui/soft'
import { cn } from '@/lib/utils'
import { warmthLabel } from './garden'
import { GardenScene } from './GardenScene'
import { useGarden, useLevelUpCheer } from './useGarden'

export function GardenMini({ today }: { today: string }) {
  const g = useGarden(today)
  useLevelUpCheer(g?.level)
  if (!g) return <div className={cn(softCard, 'min-h-[220px]')} />
  return (
    <Link to="/garden" className={cn(softCard, 'group block overflow-hidden p-0 transition-transform hover:-translate-y-0.5')} aria-label={`สวนของฉัน เลเวล ${g.level}`}>
      <GardenScene items={g.unlocked} warmth={g.warmth} compact className="aspect-[16/8] w-full" />
      <div className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold">สวนของฉัน · Lv.{g.level}</span>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs tabular-nums">วันนี้ +{g.today.total} XP</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3">
          <div className="h-full rounded-full bg-gradient-to-r from-[#7fae86] via-[#e0a92e] to-[#ef8a3c] transition-[width] duration-700" style={{ width: `${Math.max(3, g.progress * 100)}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted">
          {warmthLabel(g.warmth)} {g.next && `· อีก ${g.need - g.into} XP ได้ ${g.next.emoji}`}
        </p>
      </div>
    </Link>
  )
}
