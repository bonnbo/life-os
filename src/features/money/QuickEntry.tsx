import { useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CornerDownLeft, Zap } from 'lucide-react'
import { db } from '@/db/db'
import { useApp } from '@/app/AppProvider'
import { Badge, Button, Card } from '@/components/ui/primitives'
import { Input, Select } from '@/components/ui/form'
import { nowTime, relativeDay } from '@/lib/date'
import { fmtBaht, parseQuickEntry, sanitizePayee } from '@/lib/money'
import { useSaveExpense } from './useSaveExpense'

/** Type "กาแฟ 85" + Enter. Category / method are guessed and can be changed before saving. */
export function QuickEntry({ autoFocus }: { autoFocus?: boolean }) {
  const { today } = useApp()
  const save = useSaveExpense()
  const [text, setText] = useState('')
  const [catOverride, setCatOverride] = useState('')
  const [saving, setSaving] = useState(false)
  const cats = useLiveQuery(() => db.expenseCategories.orderBy('order').toArray(), [])
  const history = useLiveQuery(() => db.expenses.orderBy('paidAt').reverse().limit(400).toArray(), [])
  const parsed = useMemo(() => (cats ? parseQuickEntry(text, cats, history ?? [], today) : null), [text, cats, history, today])
  const categoryId = catOverride || parsed?.categoryId || ''
  const cat = cats?.find((c) => c.id === categoryId)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!parsed || !categoryId) return
    setSaving(true)
    try {
      const date = parsed.date ?? today
      const r = await save({
        paidAt: date === today ? `${date}T${nowTime()}` : date,
        amount: parsed.amount,
        categoryId,
        merchant: sanitizePayee(parsed.merchant, cat?.name),
        paymentMethod: parsed.paymentMethod,
        source: 'quick',
      })
      if (r) {
        setText('')
        setCatOverride('')
      }
    } catch {
      /* toast already shown */
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="p-4">
      <form onSubmit={submit}>
        <label htmlFor="quick-expense" className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
          <Zap className="h-4 w-4 text-accent" /> พิมพ์ด่วน
        </label>
        <div className="flex gap-2">
          <Input
            id="quick-expense"
            autoFocus={autoFocus}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setCatOverride('')
            }}
            placeholder='เช่น "กาแฟ 85", "grab 120 โอน", "ข้าว 60 เมื่อวาน"'
            className="h-11 text-base"
            autoComplete="off"
          />
          <Button type="submit" variant="primary" size="lg" disabled={!parsed || !categoryId} loading={saving} aria-label="บันทึกรายการด่วน">
            <CornerDownLeft className="h-4 w-4" />
          </Button>
        </div>
        <div className="mt-2 min-h-7 text-xs text-muted">
          {!text.trim() ? (
            'ระบบเดาหมวดจากคำที่พิมพ์และประวัติของคุณ · ใส่วิธีจ่ายต่อท้ายได้ (สด / โอน / เครดิต / เดบิต / wallet)'
          ) : !parsed ? (
            <span className="text-warning">ยังไม่เจอจำนวนเงิน — พิมพ์ตัวเลขด้วย เช่น “กาแฟ 85”</span>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="accent">{fmtBaht(parsed.amount)} บาท</Badge>
              <Select value={categoryId} onChange={(e) => setCatOverride(e.target.value)} className="h-7 w-auto py-0 text-xs" aria-label="หมวด">
                <option value="">— เลือกหมวด —</option>
                {cats?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </Select>
              {parsed.merchant && <Badge>{sanitizePayee(parsed.merchant, cat?.name)}</Badge>}
              <Badge>{parsed.paymentMethod ?? 'ไม่ระบุวิธีจ่าย'}</Badge>
              <Badge>{relativeDay(parsed.date ?? today, today)}</Badge>
              {!categoryId && <span className="text-warning">เลือกหมวดก่อนบันทึก</span>}
            </div>
          )}
        </div>
      </form>
    </Card>
  )
}
