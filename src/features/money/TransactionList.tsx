/**
 * Month transactions grouped by day (with day totals). Fast edits:
 *  - swipe right = ทำซ้ำ (copy with a new amount) · swipe left = ลบ (with undo)
 *  - long-press = ทำซ้ำ · tap amount / category = edit in place
 *  - "เลือก" mode: tick many rows (or a whole day) → change category / method or delete at once
 */
import { useMemo, useState, type ReactNode } from 'react'
import { Check, CheckSquare, Copy, Pencil, Square, Trash2, Wallet, X } from 'lucide-react'
import { PAYMENT_METHODS, type Expense, type ExpenseCategory, type PaymentMethod } from '@/domain/money'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { useToast } from '@/components/feedback'
import { Badge, Button, Card, CardHeader, EmptyState } from '@/components/ui/primitives'
import { SwipeRow } from '@/components/ui/SwipeRow'
import { formatDate, relativeDay } from '@/lib/date'
import { fmtBaht, parseAmount, sumBaht } from '@/lib/money'
import { haptic } from '@/lib/celebrate'
import { cn } from '@/lib/utils'
import { bulkDeleteExpenses, bulkUpdateExpenses, deleteExpense, restoreExpenses } from '@/services/money'
import { db } from '@/db/db'
import { RepeatExpenseModal } from './QuickMoneySheet'
import { useSaveExpense } from './useSaveExpense'

const inputOf = (e: Expense) => ({
  paidAt: e.paidAt,
  amount: e.amount,
  categoryId: e.categoryId,
  merchant: e.merchant,
  paymentMethod: e.paymentMethod,
  note: e.note,
  slipRef: e.slipRef,
  recurringId: e.recurringId,
  source: e.source,
})

export function TransactionList({ expenses, categories, title, action }: { expenses: Expense[]; categories: ExpenseCategory[]; title: string; action?: ReactNode }) {
  const { today } = useApp()
  const toast = useToast()
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [repeat, setRepeat] = useState<Expense | null>(null)
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  const groups = useMemo(() => {
    const m = new Map<string, Expense[]>()
    for (const e of [...expenses].sort((a, b) => b.paidAt.localeCompare(a.paidAt))) {
      const d = e.paidAt.slice(0, 10)
      m.set(d, [...(m.get(d) ?? []), e])
    }
    return [...m.entries()].map(([date, items]) => ({ date, items, total: sumBaht(items.map((x) => x.amount)) }))
  }, [expenses])

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const toggleDay = (items: Expense[]) =>
    setSelected((s) => {
      const n = new Set(s)
      const all = items.every((e) => n.has(e.id))
      for (const e of items) {
        if (all) n.delete(e.id)
        else n.add(e.id)
      }
      return n
    })
  const exit = () => {
    setSelecting(false)
    setSelected(new Set())
  }

  async function remove(e: Expense) {
    try {
      await deleteExpense(e.id)
      haptic(15)
      toast.success(`ลบ ${e.merchant || catById.get(e.categoryId)?.name} ${fmtBaht(e.amount)} แล้ว`, { label: 'เลิกทำ', onClick: () => void db.expenses.put(e) })
    } catch (err) {
      toast.error(err)
    }
  }

  const chosen = expenses.filter((e) => selected.has(e.id))
  async function bulk(kind: 'category' | 'method' | 'delete', value?: string) {
    const ids = chosen.map((e) => e.id)
    if (!ids.length) return
    try {
      if (kind === 'delete') {
        const prev = await bulkDeleteExpenses(ids)
        toast.success(`ลบ ${prev.length} รายการแล้ว`, { label: 'เลิกทำ', onClick: () => void restoreExpenses(prev) })
        exit()
        return
      }
      const patch = kind === 'category' ? { categoryId: value! } : { paymentMethod: (value || null) as PaymentMethod | null }
      const prev = await bulkUpdateExpenses(ids, patch)
      const what = kind === 'category' ? `ย้าย ${prev.length} รายการไป ${catById.get(value!)?.name}` : `เปลี่ยนวิธีจ่าย ${prev.length} รายการ`
      toast.success(`${what} แล้ว`, { label: 'เลิกทำ', onClick: () => void restoreExpenses(prev) })
      haptic()
    } catch (err) {
      toast.error(err)
    }
  }

  return (
    <Card>
      <CardHeader
        title={title}
        subtitle={
          <>
            {expenses.length} รายการ · <span className="money">{fmtBaht(sumBaht(expenses.map((e) => e.amount)))} บาท</span>
          </>
        }
        action={
          <span className="flex items-center gap-1">
            {action}
            {expenses.length > 0 && (
              <Button variant={selecting ? 'primary' : 'ghost'} size="sm" onClick={() => (selecting ? exit() : setSelecting(true))}>
                {selecting ? <X className="h-3.5 w-3.5" /> : <CheckSquare className="h-3.5 w-3.5" />}
                {selecting ? 'เสร็จ' : 'เลือก'}
              </Button>
            )}
          </span>
        }
      />
      {expenses.length === 0 ? (
        <EmptyState compact icon={<Wallet className="h-5 w-5" />} title="ยังไม่มีรายการ" description="กดปุ่ม + มุมขวาล่าง หรือพิมพ์ด่วนด้านบน" />
      ) : (
        <>
          {!selecting && <p className="px-5 pb-2 text-[11px] text-muted sm:hidden">ปัดขวา = ทำซ้ำ · ปัดซ้าย = ลบ · กดค้าง = ทำซ้ำเปลี่ยนยอด · แตะยอด/หมวดเพื่อแก้</p>}
          {groups.map((g) => {
            const allOn = g.items.every((e) => selected.has(e.id))
            return (
              <section key={g.date}>
                <header className="sticky top-16 z-10 flex items-center gap-2 border-y border-border/70 bg-surface-2/95 px-5 py-1.5 text-xs backdrop-blur">
                  {selecting && (
                    <button type="button" onClick={() => toggleDay(g.items)} className="text-fg-2" aria-label={`เลือกทั้งวัน ${formatDate(g.date, 'medium')}`}>
                      {allOn ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                    </button>
                  )}
                  <span className="font-semibold text-fg">{relativeDay(g.date, today)}</span>
                  <span className="text-muted">{formatDate(g.date, 'short')}</span>
                  <span className="text-muted">· {g.items.length} รายการ</span>
                  <span className="money ml-auto font-semibold tabular-nums">{fmtBaht(g.total)}</span>
                </header>
                <ul className="divide-y divide-border/70">
                  {g.items.map((e) => (
                    <ExpenseRow
                      key={e.id}
                      e={e}
                      categories={categories}
                      selecting={selecting}
                      checked={selected.has(e.id)}
                      onToggle={() => toggle(e.id)}
                      onRepeat={() => setRepeat(e)}
                      onRemove={() => void remove(e)}
                    />
                  ))}
                </ul>
              </section>
            )
          })}
          <div className="h-2" />
        </>
      )}

      {selecting && (
        <div className="animate-pop-in fixed inset-x-3 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5.25rem)] z-40 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-[22px] bg-fg p-2.5 pl-4 text-sm text-bg shadow-pop lg:bottom-6">
          <span className="mr-auto">
            เลือก <b>{chosen.length}</b> รายการ
            {chosen.length > 0 && <span className="money ml-1 opacity-70">· {fmtBaht(sumBaht(chosen.map((e) => e.amount)))} บาท</span>}
          </span>
          <select
            value=""
            disabled={!chosen.length}
            onChange={(ev) => ev.target.value && void bulk('category', ev.target.value)}
            className="h-9 rounded-full bg-bg/15 px-3 text-xs text-bg outline-none disabled:opacity-40 [&>option]:text-fg"
            aria-label="ย้ายหมวดรายการที่เลือก"
          >
            <option value="">ย้ายหมวด…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
          <select
            value="-"
            disabled={!chosen.length}
            onChange={(ev) => ev.target.value !== '-' && void bulk('method', ev.target.value)}
            className="h-9 rounded-full bg-bg/15 px-3 text-xs text-bg outline-none disabled:opacity-40 [&>option]:text-fg"
            aria-label="เปลี่ยนวิธีจ่ายรายการที่เลือก"
          >
            <option value="-">วิธีจ่าย…</option>
            <option value="">ไม่ระบุ</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!chosen.length}
            onClick={() => void bulk('delete')}
            className="inline-flex h-9 items-center gap-1 rounded-full bg-danger px-3 text-xs font-medium text-white disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" /> ลบ
          </button>
        </div>
      )}
      <RepeatExpenseModal source={repeat} onClose={() => setRepeat(null)} />
    </Card>
  )
}

function ExpenseRow({
  e,
  categories,
  selecting,
  checked,
  onToggle,
  onRepeat,
  onRemove,
}: {
  e: Expense
  categories: ExpenseCategory[]
  selecting: boolean
  checked: boolean
  onToggle: () => void
  onRepeat: () => void
  onRemove: () => void
}) {
  const dialogs = useDialogs()
  const save = useSaveExpense()
  const c = categories.find((x) => x.id === e.categoryId)
  const [editAmount, setEditAmount] = useState<string | null>(null)

  async function saveAmount() {
    if (editAmount === null) return
    const n = parseAmount(editAmount)
    setEditAmount(null)
    if (n === null || n <= 0 || n === e.amount) return
    await save({ ...inputOf(e), amount: n }, e.id).catch(() => undefined)
  }

  const row = (
    <div className={cn('group flex items-center gap-3 px-5 py-2.5', selecting && 'cursor-pointer', checked && 'bg-accent-soft/50')} onClick={selecting ? onToggle : undefined}>
      {selecting ? (
        <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl border-2 transition-colors', checked ? 'border-fg bg-fg text-bg' : 'border-border-strong')}>
          {checked && <Check className="animate-tick h-4 w-4" strokeWidth={3} />}
        </span>
      ) : (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-base">{c?.icon ?? '•'}</span>
      )}
      <div className="min-w-0 flex-1">
        <button type="button" className="block max-w-full truncate text-left text-sm text-fg" onClick={selecting ? undefined : () => dialogs.openExpense(e)} tabIndex={selecting ? -1 : 0}>
          {e.merchant || c?.name}
        </button>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
          {e.paidAt.length > 10 && <span className="tabular-nums">{e.paidAt.slice(11, 16)}</span>}
          {selecting ? (
            <span>{c?.name}</span>
          ) : (
            <select
              value={e.categoryId}
              onChange={(ev) => void save({ ...inputOf(e), categoryId: ev.target.value }, e.id).catch(() => undefined)}
              className="max-w-[10rem] cursor-pointer appearance-none truncate rounded bg-transparent pr-1 underline decoration-dotted underline-offset-2 outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-accent"
              aria-label={`หมวดของ ${e.merchant || 'รายการนี้'}`}
            >
              {categories.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.icon} {x.name}
                </option>
              ))}
            </select>
          )}
          {e.paymentMethod && <span>{e.paymentMethod}</span>}
          {e.recurringId && <Badge>คงที่</Badge>}
          {e.slipRef && <Badge tone="success">สลิป</Badge>}
        </div>
      </div>
      {editAmount !== null ? (
        <input
          autoFocus
          inputMode="decimal"
          enterKeyHint="done"
          value={editAmount}
          onFocus={(ev) => ev.currentTarget.select()}
          onChange={(ev) => setEditAmount(ev.target.value)}
          onBlur={() => void saveAmount()}
          onKeyDown={(ev) => {
            if (ev.key === 'Enter') ev.currentTarget.blur()
            if (ev.key === 'Escape') setEditAmount(null)
          }}
          className="h-9 w-24 shrink-0 rounded-lg border border-accent bg-surface px-2 text-right font-semibold tabular-nums outline-none"
          aria-label="แก้ยอด"
        />
      ) : (
        <button
          type="button"
          disabled={selecting}
          onClick={() => setEditAmount(String(e.amount))}
          className="money shrink-0 rounded-lg px-1.5 py-1 font-semibold tabular-nums hover:bg-surface-2 disabled:hover:bg-transparent"
          aria-label={`ยอด ${fmtBaht(e.amount)} บาท (แตะเพื่อแก้)`}
        >
          {fmtBaht(e.amount)}
        </button>
      )}
      {!selecting && (
        <div className="hidden shrink-0 sm:flex sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
          <Button variant="ghost" size="icon-sm" onClick={onRepeat} aria-label="ทำซ้ำ" title="ทำซ้ำ (เปลี่ยนแค่ยอด)">
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => dialogs.openExpense(e)} aria-label="แก้ไข">
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label="ลบ" className="hover:text-danger">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </div>
  )

  return (
    <li>
      {selecting ? (
        row
      ) : (
        <SwipeRow
          start={{ label: 'ทำซ้ำ', icon: <Copy className="h-4 w-4" />, color: '#3b72a8', run: onRepeat }}
          end={[{ label: 'ลบ', icon: <Trash2 className="h-4 w-4" />, color: '#c4484c', run: onRemove, dismiss: true }]}
          onLongPress={onRepeat}
        >
          {row}
        </SwipeRow>
      )}
    </li>
  )
}
