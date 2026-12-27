import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FileText, Plus } from 'lucide-react'
import { db } from '@/db/db'
import type { Expense } from '@/domain/money'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/primitives'
import { Input } from '@/components/ui/form'
import { nowTime } from '@/lib/date'
import { fmtBaht, parseAmount } from '@/lib/money'
import { haptic } from '@/lib/celebrate'
import { cn } from '@/lib/utils'
import { QuickEntry } from './QuickEntry'
import { useSaveExpense } from './useSaveExpense'

/** Floating "+" shown on every page: opens a one-line expense sheet. */
export function QuickMoneyFab() {
  const [open, setOpen] = useState(false)
  const dialogs = useDialogs()
  return (
    <>
      <button
        type="button"
        onClick={() => {
          haptic()
          setOpen(true)
        }}
        className={cn(
          'fixed right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-fg text-bg shadow-pop ring-4 ring-bg/60 transition-all duration-300',
          'bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5.25rem)] hover:scale-105 active:scale-90 lg:right-6 lg:bottom-6',
        )}
        aria-label="จดรายจ่ายด่วน"
        title="จดรายจ่ายด่วน"
      >
        <Plus className="h-6 w-6" strokeWidth={2.5} />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="จดรายจ่ายด่วน" description="พิมพ์ “กาแฟ 27” แล้วกด Enter หรือแตะปุ่มลัด" size="md">
        <QuickEntry bare autoFocus onSaved={() => setOpen(false)} />
        <div className="mt-4 flex justify-end border-t border-border pt-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setOpen(false)
              dialogs.openExpense()
            }}
          >
            <FileText className="h-3.5 w-3.5" /> กรอกแบบฟอร์มเต็ม
          </Button>
        </div>
      </Modal>
    </>
  )
}

/** "Same as before, different amount": copies an old expense to today with a new amount. */
export function RepeatExpenseModal({ source, onClose }: { source: Expense | null; onClose: () => void }) {
  if (!source) return null
  return (
    <Modal open onClose={onClose} title="ทำซ้ำรายการนี้" size="sm">
      <RepeatForm source={source} onDone={onClose} />
    </Modal>
  )
}

function RepeatForm({ source, onDone }: { source: Expense; onDone: () => void }) {
  const { today } = useApp()
  const save = useSaveExpense()
  const cat = useLiveQuery(() => db.expenseCategories.get(source.categoryId), [source.categoryId])
  const [amount, setAmount] = useState(String(source.amount))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const n = parseAmount(amount)
    if (n === null || n <= 0) return setError('ยอดไม่ถูกต้อง')
    setSaving(true)
    try {
      const r = await save({
        paidAt: `${today}T${nowTime()}`,
        amount: n,
        categoryId: source.categoryId,
        merchant: source.merchant,
        paymentMethod: source.paymentMethod,
        note: source.note,
        source: 'quick',
      })
      if (r) onDone()
    } catch {
      /* toast shown */
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
        <span className="text-2xl">{cat?.icon ?? '•'}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{source.merchant || cat?.name}</div>
          <div className="text-xs text-muted">
            {cat?.name}
            {source.paymentMethod && ` · ${source.paymentMethod}`} · ครั้งก่อน {fmtBaht(source.amount)} บาท
          </div>
        </div>
      </div>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">ยอดครั้งนี้ (บาท) · บันทึกเป็นวันนี้</span>
        <Input
          data-autofocus
          inputMode="decimal"
          enterKeyHint="done"
          value={amount}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            setAmount(e.target.value)
            setError('')
          }}
          invalid={!!error}
          className="h-12 text-xl font-semibold tabular-nums"
        />
        {error && <span className="text-xs text-danger">{error}</span>}
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          ยกเลิก
        </Button>
        <Button type="submit" variant="primary" loading={saving}>
          บันทึก
        </Button>
      </div>
    </form>
  )
}
