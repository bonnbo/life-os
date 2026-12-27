import { useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ShieldCheck } from 'lucide-react'
import { db } from '@/db/db'
import { PAYMENT_METHODS, type Expense, type PaymentMethod } from '@/domain/money'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/primitives'
import { useApp } from '@/app/AppProvider'
import { ValidationError } from '@/services/core'
import { DuplicateSlipError } from '@/services/money'
import { nowTime } from '@/lib/date'
import { lastUsed, parseAmount, sanitizePayee } from '@/lib/money'
import { useSaveExpense } from './useSaveExpense'

export type ExpenseDraft = Partial<Expense>

export function ExpenseFormModal({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: ExpenseDraft }) {
  if (!open) return null
  return (
    <Modal open onClose={onClose} title={initial?.id ? 'แก้ไขรายจ่าย' : 'บันทึกรายจ่าย'} size="md">
      <ExpenseFields initial={initial} onDone={onClose} onCancel={onClose} />
    </Modal>
  )
}

/** Shared by the modal and the slip-confirm screen. */
export function ExpenseFields({ initial, onDone, onCancel, submitLabel }: { initial?: ExpenseDraft; onDone: () => void; onCancel?: () => void; submitLabel?: string }) {
  const { today } = useApp()
  const save = useSaveExpense()
  const cats = useLiveQuery(() => db.expenseCategories.orderBy('order').toArray(), [])
  const editing = !!initial?.id
  const [v, setV] = useState({
    date: initial?.paidAt?.slice(0, 10) ?? today,
    time: initial?.paidAt?.slice(11, 16) ?? (editing ? '' : nowTime()),
    amount: initial?.amount?.toString() ?? '',
    categoryId: initial?.categoryId ?? '',
    merchant: initial?.merchant ?? '',
    paymentMethod: (initial?.paymentMethod ?? '') as PaymentMethod | '',
    note: initial?.note ?? '',
  })
  // new entry: pre-select the category + payment method used last time (until the user picks one)
  const recent = useLiveQuery(() => (editing || initial?.categoryId ? [] : db.expenses.orderBy('paidAt').reverse().limit(60).toArray()), [editing])
  const last = useMemo(() => lastUsed(recent ?? []), [recent])
  const [methodTouched, setMethodTouched] = useState(editing || !!initial?.paymentMethod)
  const categoryId = v.categoryId || last?.categoryId || ''
  const paymentMethod = methodTouched ? v.paymentMethod : v.paymentMethod || last?.paymentMethod || ''
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((s) => ({ ...s, [k]: val }))
    setErrors((e) => ({ ...e, [k]: '', _: '' }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const amount = parseAmount(v.amount)
    if (amount === null || amount <= 0) return setErrors({ amount: 'กรุณาใส่ยอดเงินที่ถูกต้อง' })
    if (!categoryId) return setErrors({ categoryId: 'กรุณาเลือกหมวด' })
    const catName = cats?.find((c) => c.id === categoryId)?.name
    setSaving(true)
    try {
      const r = await save(
        {
          paidAt: v.time ? `${v.date}T${v.time}` : v.date,
          amount,
          categoryId,
          // privacy: never store a private person's name
          merchant: sanitizePayee(v.merchant, catName),
          paymentMethod: paymentMethod || null,
          note: v.note,
          slipRef: initial?.slipRef ?? null,
          source: initial?.source ?? 'manual',
        },
        initial?.id,
      )
      if (r) onDone()
    } catch (err) {
      if (err instanceof ValidationError) setErrors(err.fields)
      else if (err instanceof DuplicateSlipError) setErrors({ _: err.message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <Field label="ยอด (บาท)" required error={errors.amount}>
          {(id) => (
            <Input id={id} data-autofocus inputMode="decimal" enterKeyHint="next" autoComplete="off" value={v.amount} onChange={(e) => set('amount', e.target.value)} placeholder="0.00" invalid={!!errors.amount} className="text-lg font-semibold tabular-nums" />
          )}
        </Field>
        <Field label="วิธีจ่าย">
          {(id) => (
            <Select
              id={id}
              value={paymentMethod}
              onChange={(e) => {
                setMethodTouched(true)
                set('paymentMethod', e.target.value as PaymentMethod | '')
              }}
              className="w-36"
            >
              <option value="">ไม่ระบุ</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="หมวด" required error={errors.categoryId}>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="หมวด">
          {cats?.map((c) => (
            <button
              type="button"
              role="radio"
              aria-checked={categoryId === c.id}
              key={c.id}
              onClick={() => set('categoryId', c.id)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs ${categoryId === c.id ? 'border-accent bg-accent-soft text-accent' : 'border-border text-fg-2 hover:bg-surface-2'}`}
            >
              {c.icon} {c.name}
            </button>
          ))}
        </div>
      </Field>
      <Field label="ร้าน / รายละเอียด" hint="ถ้าเป็นการโอนให้บุคคล ระบบจะไม่เก็บชื่อ-นามสกุล">
        {(id) => <Input id={id} value={v.merchant} onChange={(e) => set('merchant', e.target.value)} maxLength={120} placeholder="เช่น ข้าวเที่ยง, Grab (โอนให้คนขับ)" />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="วันที่จ่ายเงิน" error={errors.paidAt}>
          {(id) => <Input id={id} type="date" value={v.date} onChange={(e) => e.target.value && set('date', e.target.value)} />}
        </Field>
        <Field label="เวลา (ไม่บังคับ)">
          {(id) => <Input id={id} type="time" value={v.time} onChange={(e) => set('time', e.target.value)} />}
        </Field>
      </div>
      <Field label="หมายเหตุ">
        {(id) => <Textarea id={id} rows={2} value={v.note} onChange={(e) => set('note', e.target.value)} maxLength={500} />}
      </Field>
      {initial?.slipRef && (
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-success" /> เลขอ้างอิงสลิป {initial.slipRef} (กันบันทึกซ้ำ)
        </p>
      )}
      {errors._ && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{errors._}</p>}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            ยกเลิก
          </Button>
        )}
        <Button type="submit" variant="primary" loading={saving}>
          {submitLabel ?? (editing ? 'บันทึก' : 'บันทึกรายจ่าย')}
        </Button>
      </div>
    </form>
  )
}
