import { Link } from 'react-router'
import { ArrowRight, Wallet } from 'lucide-react'
import { useApp } from '@/app/AppProvider'
import { Card, CardHeader, CardSkeleton } from '@/components/ui/primitives'
import { fmtBaht, monthOf } from '@/lib/money'
import { cn } from '@/lib/utils'
import { useMonthSummary } from './MonthView'
import { remainingText, STATUS_BAR } from './budgetStatus'

/** Dashboard widget: this month's budget at a glance. */
export function MoneyWidget() {
  const { today } = useApp()
  const d = useMonthSummary(monthOf(today))
  const s = d?.summary
  const pct = s && s.budget > 0 ? s.spent / s.budget : 0
  const watch = s?.rows.filter((r) => r.status === 'over' || r.status === 'warn').sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0)) ?? []
  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title="งบเดือนนี้"
        icon={<Wallet className="h-4 w-4" />}
        action={
          <Link to="/money" className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-fg">
            ดูทั้งหมด <ArrowRight className="h-3 w-3" />
          </Link>
        }
      />
      <div className="flex-1 px-5 pb-4">
        {!s ? (
          <CardSkeleton rows={2} />
        ) : (
          <>
            <div className="flex items-baseline justify-between">
              <span className="money text-2xl font-semibold tabular-nums">{fmtBaht(s.spent)}</span>
              <span className="money text-xs text-muted">จาก {fmtBaht(s.budget)}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label="ใช้ไปเทียบงบ" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className={cn('h-full rounded-full', pct > 1 ? 'bg-danger' : pct >= 0.8 ? 'bg-[#e0a92e]' : 'bg-[#4f9a5e]')} style={{ width: `${Math.min(100, pct * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted">
              เหลืองบ <b className={cn('money tabular-nums', s.remainingBudget < 0 ? 'text-danger' : 'text-fg')}>{fmtBaht(s.remainingBudget)}</b>
              {s.suggestedSaving !== null && s.suggestedSaving > 0 && <> · ควรออมเพิ่ม <b className="text-success tabular-nums">{fmtBaht(s.suggestedSaving)}</b></>}
            </p>
            <ul className="mt-3 grid gap-2">
              {watch.length === 0 ? (
                <li className="text-xs text-success">✓ ทุกหมวดยังอยู่ในงบ</li>
              ) : (
                watch.slice(0, 4).map((r) => (
                  <li key={r.category.id} className="text-xs">
                    <div className="flex justify-between">
                      <span>
                        {r.category.icon} {r.category.name}
                      </span>
                      <span className={cn('money tabular-nums', r.status === 'over' ? 'font-semibold text-danger' : 'text-warning')}>{remainingText(r)}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
                      <div className={cn('h-full rounded-full', STATUS_BAR[r.status])} style={{ width: `${Math.min(100, (r.pct ?? 1) * 100)}%` }} />
                    </div>
                  </li>
                ))
              )}
            </ul>
          </>
        )}
      </div>
    </Card>
  )
}
