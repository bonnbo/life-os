/** My Garden – everything you do helps it grow. */
import { Link } from 'react-router'
import { useApp } from '@/app/AppProvider'
import { CardSkeleton } from '@/components/ui/primitives'
import { softCard } from '@/components/ui/soft'
import { cn } from '@/lib/utils'
import { GARDEN_ITEMS, warmthLabel, XP, type XpBreakdown } from './garden'
import { GardenScene } from './GardenScene'
import { useGarden, useLevelUpCheer } from './useGarden'

const SOURCES: { key: keyof Omit<XpBreakdown, 'total'>; icon: string; label: string; how: string }[] = [
  { key: 'tasks', icon: '✅', label: 'งานเสร็จ', how: `+${XP.task} ต่องาน · 3 เรื่องสำคัญ +${XP.topTask} เพิ่ม` },
  { key: 'habits', icon: '🔥', label: 'นิสัยครบ', how: `+${XP.habit} ต่อนิสัยที่ทำครบในวันนั้น` },
  { key: 'mood', icon: '😊', label: 'บันทึกอารมณ์', how: `+${XP.mood} ต่อวัน` },
  { key: 'workouts', icon: '🏃', label: 'ออกกำลังกาย', how: `+${XP.workout} ต่อครั้ง` },
  { key: 'care', icon: '🧴', label: 'ดูแลตัวเอง', how: `+${XP.care} ต่อรายการ` },
]

export function GardenPage() {
  const { today } = useApp()
  const g = useGarden(today)
  useLevelUpCheer(g?.level)
  if (!g) return <CardSkeleton rows={8} />
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <section className={cn(softCard, 'animate-rise relative overflow-hidden p-0')}>
        <GardenScene items={g.unlocked} next={g.next} warmth={g.warmth} className="aspect-[4/3] w-full sm:aspect-[16/8]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[200] flex items-start justify-between p-3 sm:p-6">
          <div className="rounded-2xl bg-white/80 px-3 py-1.5 text-[#2d2a26] shadow-card backdrop-blur sm:px-4 sm:py-2.5">
            <p className="text-xs font-medium opacity-70">สวนของฉัน 🌿</p>
            <p className="text-lg font-semibold leading-tight sm:text-2xl">Lv. {g.level}</p>
          </div>
          <div className="rounded-full bg-white/80 px-3 py-1.5 text-xs font-semibold text-[#2d2a26] shadow-card backdrop-blur tabular-nums">วันนี้ +{g.today.total} XP</div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[200] p-3 sm:p-6">
          <p className="inline-block rounded-full bg-black/35 px-3 py-1.5 text-xs text-white backdrop-blur sm:text-sm">{warmthLabel(g.warmth)}</p>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <section className={cn(softCard, 'animate-rise p-5')} style={{ '--i': 1 } as React.CSSProperties}>
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-semibold">เลเวลถัดไป</h2>
              <p className="text-sm text-muted">
                {g.next ? (
                  <>
                    อีก <b className="text-fg tabular-nums">{g.need - g.into}</b> XP ถึง Lv.{g.level + 1} → ปลดล็อก {g.next.emoji} {g.next.name}
                  </>
                ) : (
                  <>สวนครบทุกอย่างแล้ว! เก็บ XP ต่อเพื่อเลเวลที่สูงขึ้น 🌟</>
                )}
              </p>
            </div>
            <span className="text-xs text-muted tabular-nums">
              {g.into}/{g.need}
            </span>
          </div>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-surface-3">
            <div className="h-full rounded-full bg-gradient-to-r from-[#7fae86] via-[#e0a92e] to-[#ef8a3c] transition-[width] duration-700" style={{ width: `${Math.max(3, g.progress * 100)}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted tabular-nums">XP สะสมทั้งหมด {g.xp.total.toLocaleString()}</p>

          <h3 className="mt-5 mb-2 text-sm font-semibold">ได้ XP จากไหนบ้าง</h3>
          <ul className="space-y-1.5">
            {SOURCES.map((s) => (
              <li key={s.key} className="flex items-center gap-3 rounded-xl bg-surface-2/70 px-3 py-2">
                <span className="text-lg">{s.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{s.label}</span>
                  <span className="block text-[11px] text-muted">{s.how}</span>
                </span>
                <span className="text-right text-xs tabular-nums">
                  <b className={cn('block text-sm', g.today[s.key] > 0 && 'text-success')}>+{g.today[s.key]}</b>
                  <span className="text-muted">วันนี้</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">ยิ่งทำมากในวันเดียว ท้องฟ้าในสวนยิ่งอุ่นขึ้น ครบ 60 XP สวนจะสว่างเต็มที่พร้อมหิ่งห้อย ✨</p>
        </section>

        <section className={cn(softCard, 'animate-rise p-5')} style={{ '--i': 2 } as React.CSSProperties}>
          <h2 className="mb-1 font-semibold">ของสะสมในสวน</h2>
          <p className="mb-3 text-xs text-muted">
            ปลดล็อกแล้ว {g.unlocked.length}/{GARDEN_ITEMS.length}
          </p>
          <div className="grid grid-cols-4 gap-2">
            {GARDEN_ITEMS.map((it) => {
              const got = it.level <= g.level
              return (
                <div key={it.key} className={cn('flex aspect-square flex-col items-center justify-center rounded-2xl text-center', got ? 'bg-gradient-to-b from-[#fff5e4] to-[#f3e7d3] dark:from-[#3a3128] dark:to-[#2c261f]' : 'bg-surface-2/60')} title={got ? it.name : `ปลดล็อกที่ Lv.${it.level}`}>
                  <span className={cn('text-3xl leading-none', !got && 'opacity-30 blur-[1px] grayscale')}>{it.emoji}</span>
                  <span className={cn('mt-1 px-1 text-[10px] leading-tight', got ? 'text-fg-2' : 'text-muted')}>{got ? it.name : `Lv.${it.level}`}</span>
                </div>
              )
            })}
          </div>
          <Link to="/" className="mt-4 block rounded-full bg-fg py-2.5 text-center text-sm font-semibold text-bg">
            ไปทำเรื่องของวันนี้ต่อ →
          </Link>
        </section>
      </div>
    </div>
  )
}
