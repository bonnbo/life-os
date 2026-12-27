import { useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CornerDownLeft, Pin, Settings2, X, Zap } from 'lucide-react'
import { db } from '@/db/db'
import { useApp } from '@/app/AppProvider'
import { useToast } from '@/components/feedback'
import { Badge, Button, Card } from '@/components/ui/primitives'
import { Input, Select } from '@/components/ui/form'
import { PAYMENT_METHODS, type PaymentMethod } from '@/domain/money'
import { addDays, nowTime, relativeDay } from '@/lib/date'
import { fmtBaht, frequentItems, lastUsed, parseQuickEntry, sanitizePayee, type QuickEntry as Parsed } from '@/lib/money'
import { haptic } from '@/lib/celebrate'
import { cn } from '@/lib/utils'
import { updateSettings } from '@/services/settings'
import { useSaveExpense } from './useSaveExpense'

function useQuickData() {
  const cats = useLiveQuery(() => db.expenseCategories.orderBy('order').toArray(), [])
  const history = useLiveQuery(() => db.expenses.orderBy('paidAt').reverse().limit(400).toArray(), [])
  return { cats, history }
}

/** Type "กาแฟ 85" + Enter. Category / method are guessed (or remembered) and can be changed before saving. */
export function QuickEntry({ autoFocus, bare, onSaved }: { autoFocus?: boolean; bare?: boolean; onSaved?: () => void }) {
  const { today } = useApp()
  const save = useSaveExpense()
  const [text, setText] = useState('')
  const [catOverride, setCatOverride] = useState('')
  const [methodOverride, setMethodOverride] = useState<PaymentMethod | '' | null>(null)
  const [saving, setSaving] = useState(false)
  const { cats, history } = useQuickData()
  const parsed = useMemo(() => (cats ? parseQuickEntry(text, cats, history ?? [], today) : null), [text, cats, history, today])
  const last = useMemo(() => lastUsed(history ?? []), [history])
  const categoryId = catOverride || parsed?.categoryId || last?.categoryId || ''
  const remembered = !catOverride && !parsed?.categoryId && !!last?.categoryId
  const paymentMethod = methodOverride !== null ? methodOverride || null : (parsed?.paymentMethod ?? last?.paymentMethod ?? null)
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
        paymentMethod,
        source: 'quick',
      })
      if (r) {
        setText('')
        setCatOverride('')
        setMethodOverride(null)
        haptic()
        onSaved?.()
      }
    } catch {
      /* toast already shown */
    } finally {
      setSaving(false)
    }
  }

  const body = (
    <form onSubmit={submit}>
      {!bare && (
        <label htmlFor="quick-expense" className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
          <Zap className="h-4 w-4 text-accent" /> พิมพ์ด่วน
        </label>
      )}
      <div className="flex gap-2">
        <Input
          id={bare ? undefined : 'quick-expense'}
          autoFocus={autoFocus}
          data-autofocus={autoFocus || undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setCatOverride('')
          }}
          placeholder='เช่น "กาแฟ 27", "grab 120 โอน", "ข้าว 60 เมื่อวาน"'
          className="h-12 text-base"
          autoComplete="off"
          enterKeyHint="done"
          aria-label="พิมพ์รายการและยอดเงิน"
        />
        <Button type="submit" variant="primary" size="lg" className="h-12 w-12 px-0" disabled={!parsed || !categoryId} loading={saving} aria-label="บันทึกรายการด่วน">
          {!saving && <CornerDownLeft className="h-4 w-4" />}
        </Button>
      </div>
      <div className="mt-2 min-h-7 text-xs text-muted">
        {!text.trim() ? (
          'พิมพ์ชื่อ + ยอด แล้วกด Enter · ใส่วิธีจ่ายต่อท้ายได้ (สด / โอน / เครดิต / เดบิต / wallet)'
        ) : !parsed ? (
          <span className="text-warning">ยังไม่เจอจำนวนเงิน — พิมพ์ตัวเลขด้วย เช่น “กาแฟ 27”</span>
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
            <Select
              value={paymentMethod ?? ''}
              onChange={(e) => setMethodOverride(e.target.value as PaymentMethod | '')}
              className="h-7 w-auto py-0 text-xs"
              aria-label="วิธีจ่าย"
            >
              <option value="">ไม่ระบุวิธีจ่าย</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
            {parsed.merchant && <Badge>{sanitizePayee(parsed.merchant, cat?.name)}</Badge>}
            <Badge>{relativeDay(parsed.date ?? today, today)}</Badge>
            {remembered && <span className="text-muted">(หมวดล่าสุด)</span>}
            {!categoryId && <span className="text-warning">เลือกหมวดก่อนบันทึก</span>}
          </div>
        )}
      </div>
      <QuickChips pinCandidate={parsed && categoryId ? text.trim() : ''} onSaved={onSaved} />
    </form>
  )
  return bare ? body : <Card className="p-4">{body}</Card>
}

/** One-tap shortcuts: pinned phrases from settings first, then the most repeated items. */
export function QuickChips({ pinCandidate, onSaved }: { pinCandidate?: string; onSaved?: () => void }) {
  const { today, settings } = useApp()
  const toast = useToast()
  const save = useSaveExpense()
  const { cats, history } = useQuickData()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const pinned = settings.money.quickPresets
  const last = useMemo(() => lastUsed(history ?? []), [history])

  const chips = useMemo(() => {
    if (!cats) return []
    const out: { text: string; parsed: Parsed; pinned: boolean }[] = []
    for (const t of pinned) {
      const p = parseQuickEntry(t, cats, history ?? [], today)
      if (p) out.push({ text: t, parsed: p, pinned: true })
    }
    const seen = new Set(out.map((c) => `${c.parsed.merchant.toLowerCase()}|${c.parsed.amount}`))
    for (const f of frequentItems(history ?? [], { since: addDays(today, -90), limit: 8 })) {
      if (out.length >= 10) break
      const k = `${f.merchant.toLowerCase()}|${f.amount}`
      if (seen.has(k)) continue
      seen.add(k)
      out.push({ text: f.text, parsed: { amount: f.amount, merchant: f.merchant, categoryId: f.categoryId, paymentMethod: f.paymentMethod, date: null }, pinned: false })
    }
    return out
  }, [cats, history, pinned, today])

  const setPins = (next: string[]) => updateSettings({ money: { ...settings.money, quickPresets: next } }).catch(toast.error)

  async function tap(c: (typeof chips)[number]) {
    if (editing) return
    const categoryId = c.parsed.categoryId ?? last?.categoryId
    if (!categoryId) return toast.error(`ยังไม่รู้หมวดของ “${c.text}” — บันทึกแบบพิมพ์ด่วนสักครั้งก่อน`)
    const cat = cats?.find((x) => x.id === categoryId)
    setBusy(c.text)
    try {
      const date = c.parsed.date ?? today
      const r = await save({
        paidAt: date === today ? `${date}T${nowTime()}` : date,
        amount: c.parsed.amount,
        categoryId,
        merchant: sanitizePayee(c.parsed.merchant, cat?.name),
        paymentMethod: c.parsed.paymentMethod ?? last?.paymentMethod ?? null,
        source: 'quick',
      })
      if (r) {
        haptic()
        onSaved?.()
      }
    } catch {
      /* toast shown */
    } finally {
      setBusy(null)
    }
  }

  const canPin = !!pinCandidate && !pinned.includes(pinCandidate) && pinned.length < 16
  if (!chips.length && !canPin) return null
  return (
    <div className="mt-1">
      <div className="mb-1.5 flex items-center gap-2 text-[11px] text-muted">
        <span className="flex-1">แตะทีเดียวบันทึกเลย</span>
        {canPin && (
          <button type="button" onClick={() => void setPins([...pinned, pinCandidate!])} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 hover:bg-surface-2 hover:text-fg">
            <Pin className="h-3 w-3" /> ปักหมุด “{pinCandidate}”
          </button>
        )}
        {pinned.length > 0 && (
          <button type="button" onClick={() => setEditing(!editing)} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 hover:bg-surface-2 hover:text-fg', editing && 'bg-fg text-bg hover:bg-fg hover:text-bg')}>
            <Settings2 className="h-3 w-3" /> {editing ? 'เสร็จ' : 'จัดการ'}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => {
          const cat = cats?.find((x) => x.id === (c.parsed.categoryId ?? last?.categoryId))
          return (
            <span key={c.text} className="relative">
              <button
                type="button"
                onClick={() => void tap(c)}
                disabled={busy !== null || (editing && !c.pinned)}
                className={cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-all active:scale-95 disabled:opacity-50',
                  c.pinned ? 'border-fg/25 bg-surface' : 'border-border bg-surface-2/70',
                  busy === c.text && 'animate-pulse',
                  !editing && 'hover:-translate-y-px hover:shadow-card',
                )}
                aria-label={`บันทึก ${c.text}`}
              >
                <span aria-hidden>{cat?.icon ?? '•'}</span>
                <span className="max-w-[9rem] truncate">{c.parsed.merchant || cat?.name}</span>
                <b className="tabular-nums">{fmtBaht(c.parsed.amount)}</b>
              </button>
              {editing && c.pinned && (
                <button
                  type="button"
                  onClick={() => void setPins(pinned.filter((p) => p !== c.text))}
                  className="animate-pop-in absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-danger text-white shadow"
                  aria-label={`เลิกปักหมุด ${c.text}`}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          )
        })}
      </div>
    </div>
  )
}
