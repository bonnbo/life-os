import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { db } from '@/db/db'
import { useApp } from '@/app/AppProvider'
import { Button, Card, CardHeader, CardSkeleton } from '@/components/ui/primitives'
import { axisProps, ChartTooltip, Legend, useChartColors } from '@/components/charts'
import { fmtBaht, monthLabel, sumBaht, yearMatrix } from '@/lib/money'
import { cn } from '@/lib/utils'

export function YearView() {
  const { today } = useApp()
  const [year, setYear] = useState(Number(today.slice(0, 4)))
  const c = useChartColors()
  const d = useLiveQuery(async () => {
    const [expenses, categories, incomes] = await Promise.all([
      db.expenses.where('paidAt').between(`${year}-01-01`, `${year}-12-31T23:59`, true, true).toArray(),
      db.expenseCategories.orderBy('order').toArray(),
      db.incomes.where('month').startsWith(String(year)).toArray(),
    ])
    return { expenses, categories, incomes }
  }, [year])
  const m = useMemo(() => (d ? yearMatrix(year, d.expenses, d.categories) : null), [d, year])
  if (!d || !m) return <Card><CardSkeleton rows={6} /></Card>

  const budgetMonth = sumBaht(d.categories.map((x) => x.monthlyBudget))
  const income = new Map(d.incomes.map((i) => [i.month, i.amount]))
  const chart = m.months.map((mo, i) => ({ month: mo, spent: m.totals[i] || null, income: income.get(mo) ?? null }))
  const withData = m.totals.filter((t) => t > 0)
  const avg = withData.length ? sumBaht(withData) / withData.length : 0

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" onClick={() => setYear(year - 1)} aria-label="ปีก่อน">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <h2 className="min-w-[80px] text-center text-lg font-semibold">{year}</h2>
        <Button variant="ghost" size="icon-sm" onClick={() => setYear(year + 1)} aria-label="ปีถัดไป">
          <ChevronRight className="h-4 w-4" />
        </Button>
        <span className="ml-3 text-sm text-muted">
          รวมทั้งปี <b className="text-fg tabular-nums">{fmtBaht(m.grandTotal)}</b> · เฉลี่ย {fmtBaht(Math.round(avg))}/เดือน (เฉพาะเดือนที่มีข้อมูล)
        </span>
      </div>

      <Card>
        <CardHeader title="ยอดใช้จ่ายรายเดือน" subtitle={`เส้นประ = งบรวม ${fmtBaht(budgetMonth)} บาท/เดือน`} action={<Legend items={[{ label: 'ใช้ไป', color: c.s1 }, { label: 'รายรับ', color: c.s3 }]} />} />
        <div className="h-64 px-2 pb-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} margin={{ top: 8, right: 12, left: 4, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="month" {...axisProps(c)} tickFormatter={(x: string) => monthLabel(x, true).split(' ')[0]} interval={0} />
              <YAxis {...axisProps(c)} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} width={36} />
              <ReferenceLine y={budgetMonth} stroke={c.muted} strokeDasharray="4 4" />
              <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip labelFormatter={(l) => monthLabel(String(l))} formatter={(v) => (v == null ? '–' : `${fmtBaht(Number(v))} บาท`)} />} />
              <Bar dataKey="spent" name="ใช้ไป" fill={c.s1} radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Bar dataKey="income" name="รายรับ" fill={c.s3} radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <CardHeader title="หมวด × 12 เดือน" subtitle="สีแดง = เดือนที่ใช้เกินงบของหมวด" />
        <div className="overflow-x-auto pb-2">
          <table className="w-full min-w-[980px] text-xs">
            <thead>
              <tr className="border-y border-border text-muted">
                <th className="sticky left-0 bg-surface px-4 py-2 text-left font-medium">หมวด</th>
                {m.months.map((mo) => (
                  <th key={mo} className="px-2 py-2 text-right font-medium">
                    {monthLabel(mo, true).split(' ')[0]}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-medium">รวม</th>
                <th className="px-4 py-2 text-right font-medium">งบทั้งปี</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {m.rows.map((r) => (
                <tr key={r.category.id}>
                  <td className="sticky left-0 bg-surface px-4 py-2 whitespace-nowrap">
                    {r.category.icon} {r.category.name}
                  </td>
                  {r.values.map((v, i) => (
                    <td key={i} className={cn('px-2 py-2 text-right tabular-nums', v > r.category.monthlyBudget && r.category.monthlyBudget > 0 ? 'font-semibold text-danger' : v ? '' : 'text-muted/50')}>
                      {v ? fmtBaht(Math.round(v)) : '–'}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{fmtBaht(Math.round(r.total))}</td>
                  <td className="px-4 py-2 text-right text-muted tabular-nums">{fmtBaht(r.budgetYear)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border font-semibold">
                <td className="sticky left-0 bg-surface px-4 py-2">รวม</td>
                {m.totals.map((t, i) => (
                  <td key={i} className={cn('px-2 py-2 text-right tabular-nums', t > budgetMonth && 'text-danger')}>
                    {t ? fmtBaht(Math.round(t)) : '–'}
                  </td>
                ))}
                <td className="px-3 py-2 text-right tabular-nums">{fmtBaht(Math.round(m.grandTotal))}</td>
                <td className="px-4 py-2 text-right text-muted tabular-nums">{fmtBaht(budgetMonth * 12)}</td>
              </tr>
              <tr className="text-muted">
                <td className="sticky left-0 bg-surface px-4 py-2">รายรับ</td>
                {m.months.map((mo) => (
                  <td key={mo} className="px-2 py-2 text-right tabular-nums">
                    {income.has(mo) ? fmtBaht(income.get(mo)!) : '–'}
                  </td>
                ))}
                <td className="px-3 py-2 text-right tabular-nums">{fmtBaht(sumBaht([...income.values()]))}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </div>
  )
}
