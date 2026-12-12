import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, PiggyBank, Pencil, ReceiptText, Trash2, Wallet } from 'lucide-react'
import { db } from '@/db/db'
import type { Expense } from '@/domain/money'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState } from '@/components/ui/primitives'
import { Input } from '@/components/ui/form'
import { useConfirm, useToast } from '@/components/feedback'
import { formatDate } from '@/lib/date'
import { addMonthsYM, fmtBaht, monthLabel, monthOf, monthSummary, parseAmount, type BudgetStatus } from '@/lib/money'
import { cn } from '@/lib/utils'
import { deleteExpense, setIncome } from '@/services/money'
import { QuickEntry } from './QuickEntry'

export const STATUS_BAR: Record<BudgetStatus, string> = { ok: 'bg-accent', warn: 'bg-warning', over: 'bg-danger', none: 'bg-surface-3' }

export function useMonthSummary(month: string) {
  const { settings } = useApp()
  const data = useLiveQuery(async () => {
    const [expenses, categories, income] = await Promise.all([
      db.expenses.where('paidAt').between(`${month}-01`, `${month}-31T23:59`, true, true).toArray(),
      db.expenseCategories.orderBy('order').toArray(),
      db.incomes.where('month').equals(month).first(),
    ])
    return { expenses, categories, income }
  }, [month])
  return useMemo(() => {
    if (!data) return null
    const m = settings.money
    return {
      ...data,
      summary: monthSummary({ month, expenses: data.expenses, categories: data.categories, income: data.income?.amount ?? null, baseIncome: m.baseIncome, surplusSaveRate: m.surplusSaveRate, warnAt: m.warnAt }),
    }
  }, [data, month, settings.money])
}

export function MonthView() {
  const { today, settings } = useApp()
  const current = monthOf(today)
  const [month, setMonth] = useState(current)
  const [catFilter, setCatFilter] = useState<string | null>(null)
  const d = useMonthSummary(month)
  const dialogs = useDialogs()
  const toast = useToast()
  const confirm = useConfirm()

  if (!d) return <Card><CardSkeleton rows={6} /></Card>
  const s = d.summary
  const catById = new Map(d.categories.map((c) => [c.id, c]))
  const list = [...d.expenses].filter((e) => !catFilter || e.categoryId === catFilter).sort((a, b) => b.paidAt.localeCompare(a.paidAt))
  const pctAll = s.budget > 0 ? s.spent / s.budget : 0

  const remove = async (e: Expense) => {
    if (!(await confirm({ title: 'ลบรายการนี้?', message: `${fmtBaht(e.amount)} บาท · ${e.merchant || catById.get(e.categoryId)?.name}`, confirmLabel: 'ลบ', danger: true }))) return
    await deleteExpense(e.id).catch(toast.error)
    toast.success('ลบแล้ว', { label: 'เลิกทำ', onClick: () => void db.expenses.put(e) })
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" onClick={() => setMonth(addMonthsYM(month, -1))} aria-label="เดือนก่อน">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <h2 className="min-w-[150px] text-center text-lg font-semibold">{monthLabel(month)}</h2>
          <Button variant="ghost" size="icon-sm" onClick={() => setMonth(addMonthsYM(month, 1))} aria-label="เดือนถัดไป">
            <ChevronRight className="h-4 w-4" />
          </Button>
          {month !== current && (
            <Button variant="outline" size="sm" onClick={() => setMonth(current)}>
              เดือนนี้
            </Button>
          )}
        </div>
        <span className="text-xs text-muted">{s.count} รายการ</span>
      </div>

      {s.budget === 0 && (
        <Link to="/money?tab=setup" className="rounded-xl border border-dashed border-accent/60 bg-accent-soft/40 px-4 py-3 text-sm text-fg-2 hover:bg-accent-soft/70">
          <b className="text-fg">ยังไม่ได้ตั้งงบรายเดือน</b> — นำเข้าไฟล์ตั้งค่าส่วนตัว หรือกำหนดงบแต่ละหมวดเองที่แท็บ “ตั้งค่างบ” →
        </Link>
      )}

      {month === current && <QuickEntry />}

      {/* headline figures */}
      <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <MoneyHero summary={s} warnAt={settings.money.warnAt} />
        <IncomeCard month={month} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        {/* category table */}
        <Card className="overflow-hidden">
          <CardHeader title="งบตามหมวด" subtitle="แตะหมวดเพื่อดูรายการ" icon={<Wallet className="h-4 w-4" />} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm sm:min-w-[520px]">
              <thead>
                <tr className="border-y border-border text-left text-xs text-muted">
                  <th className="px-5 py-2 font-medium">หมวด</th>
                  <th className="px-2 py-2 text-right font-medium">ใช้ไป</th>
                  <th className="hidden px-2 py-2 text-right font-medium sm:table-cell">งบ</th>
                  <th className="px-2 py-2 text-right font-medium">คงเหลือ</th>
                  <th className="px-3 py-2 text-right font-medium sm:w-32 sm:px-5 sm:text-left">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {s.rows.map((r) => (
                  <tr
                    key={r.category.id}
                    onClick={() => setCatFilter(catFilter === r.category.id ? null : r.category.id)}
                    className={cn('cursor-pointer hover:bg-surface-2/60', catFilter === r.category.id && 'bg-accent-soft/40', r.status === 'over' && 'text-danger')}
                  >
                    <td className="py-2.5 pr-2 pl-4 sm:px-5">
                      <span className="mr-1.5">{r.category.icon}</span>
                      {r.category.name}
                      {r.count > 0 && <span className="ml-1.5 text-xs text-muted">({r.count})</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-medium tabular-nums">{r.spent ? fmtBaht(r.spent) : '–'}</td>
                    <td className="hidden px-2 py-2.5 text-right text-muted tabular-nums sm:table-cell">{fmtBaht(r.budget)}</td>
                    <td className={cn('px-2 py-2.5 text-right tabular-nums', r.remaining < 0 ? 'font-semibold text-danger' : '')}>{fmtBaht(r.remaining)}</td>
                    <td className="px-3 py-2.5 sm:px-5">
                      <div className="flex items-center justify-end gap-2 sm:justify-start">
                        <div className="hidden h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3 sm:block">
                          <div className={cn('h-full rounded-full', STATUS_BAR[r.status])} style={{ width: `${Math.min(100, (r.pct ?? (r.spent ? 1 : 0)) * 100)}%` }} />
                        </div>
                        <span className={cn('w-10 text-right text-xs tabular-nums', r.status === 'over' ? 'font-semibold text-danger' : r.status === 'warn' ? 'text-warning' : 'text-muted')}>
                          {r.pct === null ? (r.spent ? '!' : '–') : `${Math.round(r.pct * 100)}%`}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border font-semibold">
                  <td className="px-5 py-2.5">รวม</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmtBaht(s.spent)}</td>
                  <td className="hidden px-2 py-2.5 text-right tabular-nums sm:table-cell">{fmtBaht(s.budget)}</td>
                  <td className={cn('px-2 py-2.5 text-right tabular-nums', s.remainingBudget < 0 && 'text-danger')}>{fmtBaht(s.remainingBudget)}</td>
                  <td className="px-3 py-2.5 text-right text-xs text-muted sm:px-5 sm:text-left">{Math.round(pctAll * 100)}%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>

        <div className="grid content-start gap-4">
          <Card>
            <CardHeader title="5 รายการที่จ่ายหนักสุด" icon={<ReceiptText className="h-4 w-4" />} />
            <ol className="grid gap-1 px-5 pb-4 text-sm">
              {s.top.length === 0 && <li className="text-xs text-muted">ยังไม่มีรายการ</li>}
              {s.top.map((e, i) => (
                <li key={e.id} className="flex items-center gap-3">
                  <span className="w-4 text-xs text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{e.merchant || catById.get(e.categoryId)?.name}</span>
                  <span className="shrink-0 font-medium tabular-nums">{fmtBaht(e.amount)}</span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      {/* transactions */}
      <Card>
        <CardHeader
          title={catFilter ? `รายการ: ${catById.get(catFilter)?.name}` : 'รายการทั้งหมด'}
          subtitle={`${list.length} รายการ`}
          action={
            catFilter && (
              <Button variant="ghost" size="sm" onClick={() => setCatFilter(null)}>
                ดูทั้งหมด
              </Button>
            )
          }
        />
        {list.length === 0 ? (
          <EmptyState compact icon={<Wallet className="h-5 w-5" />} title="ยังไม่มีรายการ" description="พิมพ์ด่วนด้านบน หรืออัปโหลดสลิปในแท็บ “สลิป”" />
        ) : (
          <ul className="divide-y divide-border">
            {list.map((e) => {
              const c = catById.get(e.categoryId)
              return (
                <li key={e.id} className="group flex items-center gap-3 px-5 py-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-base">{c?.icon ?? '•'}</span>
                  <button className="min-w-0 flex-1 text-left" onClick={() => dialogs.openExpense(e)}>
                    <div className="truncate text-sm text-fg">{e.merchant || c?.name}</div>
                    <div className="flex flex-wrap gap-x-2 text-xs text-muted">
                      <span>
                        {formatDate(e.paidAt.slice(0, 10), 'short')}
                        {e.paidAt.length > 10 && ` ${e.paidAt.slice(11, 16)}`}
                      </span>
                      <span>{c?.name}</span>
                      {e.paymentMethod && <span>{e.paymentMethod}</span>}
                      {e.recurringId && <Badge>คงที่</Badge>}
                      {e.slipRef && <Badge tone="success">สลิป</Badge>}
                    </div>
                  </button>
                  <span className="shrink-0 font-semibold tabular-nums">{fmtBaht(e.amount)}</span>
                  <div className="flex shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                    <Button variant="ghost" size="icon-sm" onClick={() => dialogs.openExpense(e)} aria-label="แก้ไข">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => remove(e)} aria-label="ลบ" className="hover:text-danger">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}

function IncomeCard({ month }: { month: string }) {
  const { settings } = useApp()
  const d = useMonthSummary(month)
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState('')
  if (!d) return null
  const s = d.summary
  const save = async () => {
    const n = val.trim() === '' ? null : parseAmount(val)
    if (val.trim() !== '' && (n === null || n < 0)) return toast.error('ยอดรายรับไม่ถูกต้อง')
    await setIncome(month, n).then(() => toast.success('บันทึกรายรับแล้ว'), toast.error)
    setEditing(false)
  }
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <PiggyBank className="h-4 w-4 text-accent" /> รายรับและการออม
        </span>
        {!editing && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setVal(s.income?.toString() ?? '')
              setEditing(true)
            }}
          >
            {s.income === null ? 'กรอกรายรับ' : 'แก้ไข'}
          </Button>
        )}
      </div>
      {editing ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <Input autoFocus inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder="เช่น 28500" aria-label={`รายรับ ${monthLabel(month)}`} />
          <Button type="submit" variant="primary">
            บันทึก
          </Button>
        </form>
      ) : null}
      <dl className="mt-3 grid gap-1.5 text-sm">
        <Row label="รายรับเดือนนี้" value={s.income === null ? 'ยังไม่ได้กรอก' : fmtBaht(s.income)} muted={s.income === null} />
        <Row label="เหลือจริง (รายรับ − ใช้ไป)" value={s.actualLeft === null ? '–' : fmtBaht(s.actualLeft)} tone={s.actualLeft !== null && s.actualLeft < 0 ? 'danger' : undefined} />
        <Row label={s.base > 0 ? `ส่วนเกินจากฐาน ${fmtBaht(s.base)}` : 'ส่วนเกินจากฐาน (ยังไม่ได้ตั้งฐาน)'} value={s.surplus === null ? '–' : fmtBaht(s.surplus, { sign: true })} />
        <div className="mt-1 flex items-center justify-between rounded-lg bg-success-soft px-3 py-2">
          <dt className="text-success">ควรโอนเข้าออม ({Math.round(settings.money.surplusSaveRate * 100)}% ของส่วนเกิน)</dt>
          <dd className="text-lg font-semibold text-success tabular-nums">{s.suggestedSaving === null ? '–' : fmtBaht(s.suggestedSaving)}</dd>
        </div>
      </dl>
    </Card>
  )
}

function Row({ label, value, muted, tone }: { label: string; value: string; muted?: boolean; tone?: 'danger' }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className={cn('font-medium tabular-nums', muted && 'text-muted', tone === 'danger' && 'text-danger')}>{value}</dd>
    </div>
  )
}

const SEGMENT = ['#7fae86', '#6b9ac4', '#ef8a3c', '#a58bd6', '#e89aa0', '#d9b44a', '#5fb3a8', '#c7845f', '#8a9aa8']

/** "Left this month" hero: big remaining figure + stacked bar of spending by category. */
function MoneyHero({ summary: s, warnAt }: { summary: ReturnType<typeof monthSummary>; warnAt: number }) {
  const hasIncome = s.income !== null && s.income > 0
  const left = hasIncome ? s.actualLeft! : s.remainingBudget
  const base = hasIncome ? s.income! : s.budget
  const rows = s.rows.filter((r) => r.spent > 0).sort((a, b) => b.spent - a.spent)
  const total = Math.max(base, s.spent, 1)
  const pctUsed = base > 0 ? s.spent / base : 0
  return (
    <section className="rounded-[28px] bg-surface p-6 shadow-card ring-1 ring-border/60">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs text-muted">{hasIncome ? 'เหลือใช้เดือนนี้' : 'งบคงเหลือเดือนนี้'}</div>
          <div className={cn('text-5xl font-semibold tracking-tight tabular-nums', left < 0 && 'text-danger')}>{fmtBaht(left)}</div>
          <div className="mt-1 text-xs text-muted">
            {hasIncome ? `รายรับ ${fmtBaht(s.income!)} – ใช้ไป ${fmtBaht(s.spent)}` : `งบ ${fmtBaht(s.budget)} – ใช้ไป ${fmtBaht(s.spent)}`}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
          {[
            ['ใช้ไป', fmtBaht(s.spent)],
            ['งบรวม', fmtBaht(s.budget)],
            ['รายการ', String(s.count)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-surface-2 px-3 py-2">
              <div className="text-[11px] text-muted">{k}</div>
              <div className="font-semibold tabular-nums">{v}</div>
            </div>
          ))}
        </div>
      </div>
      <div
        className="mt-5 flex h-4 overflow-hidden rounded-full bg-surface-3"
        role="img"
        aria-label={`ใช้ไป ${Math.round(pctUsed * 100)}% ของ${hasIncome ? 'รายรับ' : 'งบ'}`}
      >
        {rows.map((r, i) => (
          <div key={r.category.id} className="h-full border-r-2 border-surface last:border-r-0" style={{ width: `${(r.spent / total) * 100}%`, background: SEGMENT[i % SEGMENT.length] }} title={`${r.category.name} ${fmtBaht(r.spent)}`} />
        ))}
        {left > 0 && <div className="h-full flex-1 bg-[repeating-linear-gradient(135deg,transparent_0_6px,var(--border)_6px_8px)]" title={`เหลือ ${fmtBaht(left)}`} />}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {rows.map((r, i) => (
          <li key={r.category.id} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ background: SEGMENT[i % SEGMENT.length] }} />
            {r.category.icon} {r.category.name} <span className="text-fg-2 tabular-nums">{fmtBaht(r.spent)}</span>
          </li>
        ))}
        {left > 0 && <li className="inline-flex items-center gap-1.5">เหลือ <span className="text-fg-2 tabular-nums">{fmtBaht(left)}</span></li>}
      </ul>
      {pctUsed >= warnAt && <p className={cn('mt-3 text-xs', pctUsed > 1 ? 'text-danger' : 'text-warning')}>ใช้ไปแล้ว {Math.round(pctUsed * 100)}% ของ{hasIncome ? 'รายรับ' : 'งบ'}เดือนนี้</p>}
    </section>
  )
}
