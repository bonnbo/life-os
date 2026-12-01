import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FileSpreadsheet, Pencil, Plus, Repeat, Settings2, Trash2, Wallet } from 'lucide-react'
import { db } from '@/db/db'
import { PAYMENT_METHODS, type ExpenseCategory, type PaymentMethod, type RecurringExpense } from '@/domain/money'
import { useApp } from '@/app/AppProvider'
import { Badge, Button, Card, CardHeader } from '@/components/ui/primitives'
import { Field, Input, Select } from '@/components/ui/form'
import { Modal } from '@/components/ui/Modal'
import { useConfirm, useToast } from '@/components/feedback'
import { fmtBaht, monthLabel, monthOf, parseAmount, parseExpenseCSV, sumBaht } from '@/lib/money'
import { errorMessage } from '@/lib/utils'
import { ValidationError } from '@/services/core'
import { applySetupPack, commitImport, deleteCategory, deleteRecurringExpense, parseSetupPack, planImport, saveCategory, saveRecurringExpense, type ImportPlan } from '@/services/money'
import type { MoneySetupPack } from '@/domain/money'
import { updateSettings } from '@/services/settings'

export function MoneySetup() {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="grid content-start gap-4">
        <PlanningCard />
        <CategoriesCard />
      </div>
      <div className="grid content-start gap-4">
        <RecurringCard />
        <ImportCard />
      </div>
    </div>
  )
}

function PlanningCard() {
  const { settings } = useApp()
  const toast = useToast()
  const m = settings.money
  const [base, setBase] = useState(String(m.baseIncome))
  const save = (patch: Partial<typeof m>) => updateSettings({ money: { ...m, ...patch } }).then(() => toast.success('บันทึกแล้ว'), toast.error)
  return (
    <Card>
      <CardHeader title="หลักการคิดเงิน" icon={<Settings2 className="h-4 w-4" />} />
      <div className="grid gap-4 px-5 pb-5 sm:grid-cols-3">
        <Field label="ฐานรายได้ที่ใช้คิด (บาท)" hint="รายรับจริงไม่เท่ากันทุกเดือน — ส่วนที่เกินฐานนี้คือส่วนเกิน">
          {(id) => (
            <div className="flex gap-2">
              <Input id={id} inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} />
              <Button
                disabled={parseAmount(base) === m.baseIncome}
                onClick={() => {
                  const n = parseAmount(base)
                  if (n === null || n < 0) return toast.error('ตัวเลขไม่ถูกต้อง')
                  save({ baseIncome: n })
                }}
              >
                บันทึก
              </Button>
            </div>
          )}
        </Field>
        <Field label="ออมจากส่วนเกิน">
          {(id) => (
            <Select id={id} value={m.surplusSaveRate} onChange={(e) => save({ surplusSaveRate: Number(e.target.value) })}>
              {[0.5, 0.6, 0.7, 0.8, 0.9, 1].map((r) => (
                <option key={r} value={r}>
                  {Math.round(r * 100)}%
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="เตือนเมื่อใช้งบถึง">
          {(id) => (
            <Select id={id} value={m.warnAt} onChange={(e) => save({ warnAt: Number(e.target.value) })}>
              {[0.7, 0.8, 0.9].map((r) => (
                <option key={r} value={r}>
                  {Math.round(r * 100)}%
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </Card>
  )
}

function CategoriesCard() {
  const cats = useLiveQuery(() => db.expenseCategories.orderBy('order').toArray(), [])
  const [edit, setEdit] = useState<Partial<ExpenseCategory> | null>(null)
  const total = sumBaht(cats?.map((c) => c.monthlyBudget) ?? [])
  return (
    <Card>
      <CardHeader
        title="หมวดและงบต่อเดือน"
        subtitle={`รวม ${fmtBaht(total)} บาท`}
        icon={<Wallet className="h-4 w-4" />}
        action={
          <Button variant="ghost" size="sm" onClick={() => setEdit({ name: '', monthlyBudget: 0, icon: '' })}>
            <Plus className="h-3.5 w-3.5" /> เพิ่มหมวด
          </Button>
        }
      />
      <ul className="divide-y divide-border">
        {cats?.map((c) => (
          <li key={c.id} className="flex items-center gap-3 px-5 py-2 text-sm">
            <span className="w-6">{c.icon}</span>
            <span className="flex-1">
              {c.name}
              {(c.maxPerMonth || c.maxPerTxn) && (
                <span className="ml-2 text-xs text-muted">
                  {c.maxPerMonth && `${c.maxPerMonth} ครั้ง/เดือน`}
                  {c.maxPerMonth && c.maxPerTxn && ' · '}
                  {c.maxPerTxn && `≤ ${fmtBaht(c.maxPerTxn)}/ครั้ง`}
                </span>
              )}
            </span>
            <span className="font-medium tabular-nums">{fmtBaht(c.monthlyBudget)}</span>
            <Button variant="ghost" size="icon-sm" onClick={() => setEdit(c)} aria-label={`แก้ไขหมวด ${c.name}`}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </li>
        ))}
      </ul>
      {edit && <CategoryDialog initial={edit} categories={cats ?? []} onClose={() => setEdit(null)} />}
    </Card>
  )
}

function CategoryDialog({ initial, categories, onClose }: { initial: Partial<ExpenseCategory>; categories: ExpenseCategory[]; onClose: () => void }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [v, setV] = useState({
    name: initial.name ?? '',
    icon: initial.icon ?? '',
    budget: String(initial.monthlyBudget ?? 0),
    maxPerMonth: initial.maxPerMonth?.toString() ?? '',
    maxPerTxn: initial.maxPerTxn?.toString() ?? '',
  })
  const [moveTo, setMoveTo] = useState(categories.find((c) => c.id !== initial.id && c.name === 'อื่นๆ')?.id ?? categories.find((c) => c.id !== initial.id)?.id ?? '')
  const [err, setErr] = useState<Record<string, string>>({})
  const save = async () => {
    try {
      await saveCategory({
        id: initial.id,
        name: v.name,
        icon: v.icon,
        monthlyBudget: parseAmount(v.budget) ?? -1,
        maxPerMonth: v.maxPerMonth ? Number(v.maxPerMonth) : null,
        maxPerTxn: v.maxPerTxn ? parseAmount(v.maxPerTxn) : null,
      })
      toast.success('บันทึกหมวดแล้ว')
      onClose()
    } catch (e) {
      if (e instanceof ValidationError) setErr(e.fields)
      else toast.error(e)
    }
  }
  const remove = async () => {
    const target = categories.find((c) => c.id === moveTo)
    if (!(await confirm({ title: `ลบหมวด “${initial.name}”?`, message: `รายการเดิมทั้งหมดในหมวดนี้จะย้ายไปที่ “${target?.name}”`, confirmLabel: 'ลบหมวด', danger: true }))) return
    await deleteCategory(initial.id!, moveTo).then(() => {
      toast.success('ลบหมวดแล้ว')
      onClose()
    }, toast.error)
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={initial.id ? 'แก้ไขหมวด' : 'เพิ่มหมวด'}
      size="sm"
      footer={
        <>
          {initial.id && categories.length > 1 && (
            <Button variant="ghost" className="mr-auto text-danger" onClick={remove}>
              <Trash2 className="h-3.5 w-3.5" /> ลบ
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="primary" onClick={save}>
            บันทึก
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <div className="grid grid-cols-[64px_1fr] gap-3">
          <Field label="ไอคอน">{(id) => <Input id={id} value={v.icon} maxLength={4} onChange={(e) => setV({ ...v, icon: e.target.value })} />}</Field>
          <Field label="ชื่อหมวด" error={err.name}>{(id) => <Input id={id} data-autofocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={40} />}</Field>
        </div>
        <Field label="งบต่อเดือน (บาท)" error={err.monthlyBudget}>{(id) => <Input id={id} inputMode="decimal" value={v.budget} onChange={(e) => setV({ ...v, budget: e.target.value })} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="จำกัดครั้ง/เดือน" hint="ว่าง = ไม่จำกัด">{(id) => <Input id={id} inputMode="numeric" value={v.maxPerMonth} onChange={(e) => setV({ ...v, maxPerMonth: e.target.value.replace(/\D/g, '') })} />}</Field>
          <Field label="สูงสุดต่อครั้ง (บาท)" hint="ว่าง = ไม่จำกัด">{(id) => <Input id={id} inputMode="decimal" value={v.maxPerTxn} onChange={(e) => setV({ ...v, maxPerTxn: e.target.value })} />}</Field>
        </div>
        {initial.id && categories.length > 1 && (
          <Field label="ถ้าลบหมวดนี้ ย้ายรายการไปที่">
            {(id) => (
              <Select id={id} value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                {categories
                  .filter((c) => c.id !== initial.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
        )}
      </div>
    </Modal>
  )
}

function RecurringCard() {
  const { today } = useApp()
  const rules = useLiveQuery(() => db.recurringExpenses.toArray(), [])
  const cats = useLiveQuery(() => db.expenseCategories.orderBy('order').toArray(), [])
  const [edit, setEdit] = useState<Partial<RecurringExpense> | null>(null)
  const catName = new Map(cats?.map((c) => [c.id, c.name]))
  const current = monthOf(today)
  const active = rules?.filter((r) => r.active && (!r.endMonth || r.endMonth >= current)) ?? []
  return (
    <Card>
      <CardHeader
        title="รายจ่ายคงที่"
        subtitle={`เดือนนี้ ${fmtBaht(sumBaht(active.map((r) => r.amount)))} บาท · ระบบสร้างรายการให้ทุกวันที่ 1`}
        icon={<Repeat className="h-4 w-4" />}
        action={
          <Button variant="ghost" size="sm" onClick={() => setEdit({ dayOfMonth: 1, startMonth: current })}>
            <Plus className="h-3.5 w-3.5" /> เพิ่ม
          </Button>
        }
      />
      <ul className="divide-y divide-border">
        {rules?.map((r) => {
          const ended = r.endMonth && r.endMonth < current
          return (
            <li key={r.id} className={`flex items-center gap-3 px-5 py-2.5 text-sm ${ended || !r.active ? 'opacity-50' : ''}`}>
              <div className="min-w-0 flex-1">
                <div className="truncate">{r.name}</div>
                <div className="text-xs text-muted">
                  {catName.get(r.categoryId)} · วันที่ {r.dayOfMonth} {r.endMonth && `· ถึง ${monthLabel(r.endMonth, true)}`} {ended && <Badge>จบแล้ว</Badge>}
                </div>
              </div>
              <span className="font-medium tabular-nums">{fmtBaht(r.amount)}</span>
              <Button variant="ghost" size="icon-sm" onClick={() => setEdit(r)} aria-label={`แก้ไข ${r.name}`}>
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            </li>
          )
        })}
      </ul>
      {edit && <RecurringDialog initial={edit} onClose={() => setEdit(null)} />}
    </Card>
  )
}

function RecurringDialog({ initial, onClose }: { initial: Partial<RecurringExpense>; onClose: () => void }) {
  const toast = useToast()
  const confirm = useConfirm()
  const cats = useLiveQuery(() => db.expenseCategories.orderBy('order').toArray(), [])
  const [v, setV] = useState({
    name: initial.name ?? '',
    amount: initial.amount?.toString() ?? '',
    categoryId: initial.categoryId ?? '',
    dayOfMonth: String(initial.dayOfMonth ?? 1),
    startMonth: initial.startMonth ?? '',
    endMonth: initial.endMonth ?? '',
    paymentMethod: (initial.paymentMethod ?? '') as PaymentMethod | '',
    active: initial.active ?? true,
  })
  const [err, setErr] = useState<Record<string, string>>({})
  const save = async () => {
    try {
      await saveRecurringExpense({
        id: initial.id,
        name: v.name,
        amount: parseAmount(v.amount) ?? 0,
        categoryId: v.categoryId,
        dayOfMonth: Number(v.dayOfMonth),
        startMonth: v.startMonth,
        endMonth: v.endMonth || null,
        paymentMethod: v.paymentMethod || null,
        active: v.active,
      })
      toast.success('บันทึกรายจ่ายคงที่แล้ว')
      onClose()
    } catch (e) {
      if (e instanceof ValidationError) setErr(e.fields)
      else toast.error(e)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={initial.id ? 'แก้ไขรายจ่ายคงที่' : 'เพิ่มรายจ่ายคงที่'}
      description="แก้แล้วมีผลกับเดือนถัดไป รายการที่สร้างไปแล้วไม่เปลี่ยน"
      footer={
        <>
          {initial.id && (
            <Button
              variant="ghost"
              className="mr-auto text-danger"
              onClick={async () => {
                if (!(await confirm({ title: 'ลบรายจ่ายคงที่?', message: `“${initial.name}” จะไม่ถูกสร้างอีก — รายการเดือนก่อนๆ ยังอยู่`, confirmLabel: 'ลบ', danger: true }))) return
                await deleteRecurringExpense(initial.id!).then(onClose, toast.error)
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> ลบ
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="primary" onClick={save}>
            บันทึก
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="ชื่อ" error={err.name}>{(id) => <Input id={id} data-autofocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={120} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="ยอด (บาท)" error={err.amount}>{(id) => <Input id={id} inputMode="decimal" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} />}</Field>
          <Field label="จ่ายวันที่" error={err.dayOfMonth} hint="31 = วันสุดท้ายของเดือน">{(id) => <Input id={id} type="number" min={1} max={31} value={v.dayOfMonth} onChange={(e) => setV({ ...v, dayOfMonth: e.target.value })} />}</Field>
        </div>
        <Field label="หมวด" error={err.categoryId}>
          {(id) => (
            <Select id={id} value={v.categoryId} onChange={(e) => setV({ ...v, categoryId: e.target.value })}>
              <option value="">— เลือก —</option>
              {cats?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="เริ่มเดือน" error={err.startMonth}>{(id) => <Input id={id} type="month" value={v.startMonth} onChange={(e) => setV({ ...v, startMonth: e.target.value })} />}</Field>
          <Field label="ถึงเดือน (ไม่บังคับ)" error={err.endMonth}>{(id) => <Input id={id} type="month" value={v.endMonth} onChange={(e) => setV({ ...v, endMonth: e.target.value })} />}</Field>
        </div>
        <Field label="วิธีจ่าย">
          {(id) => (
            <Select id={id} value={v.paymentMethod} onChange={(e) => setV({ ...v, paymentMethod: e.target.value as PaymentMethod | '' })}>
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
    </Modal>
  )
}

function ImportCard() {
  const toast = useToast()
  const file = useRef<HTMLInputElement>(null)
  const [plan, setPlan] = useState<(ImportPlan & { errors: string[]; name: string }) | null>(null)
  const [pack, setPack] = useState<{ pack: MoneySetupPack; name: string; rows: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const onFile = async (f?: File) => {
    if (!f) return
    try {
      const text = await f.text()
      if (/\.json$/i.test(f.name) || text.trimStart().startsWith('{')) {
        const p = parseSetupPack(text)
        setPack({ pack: p, name: f.name, rows: p.expensesCsv ? parseExpenseCSV(p.expensesCsv).rows.length : 0 })
        return
      }
      const { rows, errors } = parseExpenseCSV(text)
      setPlan({ ...(await planImport(rows)), errors, name: f.name })
    } catch (e) {
      toast.error(e instanceof ValidationError ? e.message : `อ่านไฟล์ไม่ได้: ${errorMessage(e)}`)
    } finally {
      if (file.current) file.current.value = ''
    }
  }
  return (
    <Card>
      <CardHeader title="นำเข้าข้อมูล" subtitle="ไฟล์ตั้งค่าส่วนตัว (.json) หรือ CSV จาก Google Sheets" icon={<FileSpreadsheet className="h-4 w-4" />} />
      <div className="grid gap-3 px-5 pb-5 text-sm">
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted">
          <li><b className="text-fg-2">ไฟล์ตั้งค่า (.json)</b> — งบรายหมวด กติกา รายจ่ายคงที่ ฐานรายได้ และประวัติ ในไฟล์เดียว</li>
          <li><b className="text-fg-2">CSV</b> — ชีต “บันทึกรายจ่าย” → ไฟล์ → ดาวน์โหลด → CSV</li>
        </ul>
        <p className="text-xs text-muted">รายการที่มีอยู่แล้ว (เลขอ้างอิงสลิปเดียวกัน หรือวันที่+ยอด+ร้านตรงกัน) จะถูกข้าม นำเข้าซ้ำได้ปลอดภัย</p>
        <Button className="justify-self-start" onClick={() => file.current?.click()}>
          <FileSpreadsheet className="h-4 w-4" /> เลือกไฟล์ (.json / .csv)
        </Button>
        <input ref={file} type="file" accept=".csv,.json,text/csv,application/json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} aria-label="เลือกไฟล์นำเข้า" />
      </div>
      <Modal
        open={!!pack}
        onClose={() => setPack(null)}
        title="นำเข้าไฟล์ตั้งค่าการเงิน"
        description={pack?.name}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPack(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  const r = await applySetupPack(pack!.pack)
                  toast.success(`ตั้งค่าแล้ว · งบ ${r.categoriesUpdated + r.categoriesCreated} หมวด · รายจ่ายคงที่ ${r.recurringAdded} · ประวัติ ${r.plan?.toAdd.length ?? 0} รายการ`)
                  if (r.errors.length) toast.info(r.errors.slice(0, 3).join(' · '))
                  setPack(null)
                } catch (e) {
                  toast.error(e)
                } finally {
                  setBusy(false)
                }
              }}
            >
              นำเข้า
            </Button>
          </>
        }
      >
        {pack && (
          <ul className="grid gap-1.5 text-sm">
            <li>งบรายหมวด: <b>{pack.pack.categories.length} หมวด</b> (รวม {fmtBaht(sumBaht(pack.pack.categories.map((c) => c.monthlyBudget)))} บาท/เดือน)</li>
            {pack.pack.baseIncome !== undefined && <li>ฐานรายได้ที่ใช้คิด: <b>{fmtBaht(pack.pack.baseIncome)}</b> บาท</li>}
            <li>รายจ่ายคงที่: <b>{pack.pack.recurring.length} รายการ</b> (ไม่สร้างซ้ำถ้ามีชื่อเดิมอยู่แล้ว)</li>
            <li>ประวัติรายจ่าย: <b>{pack.rows} รายการ</b> (ข้ามรายการที่มีอยู่แล้ว)</li>
            <li className="pt-1 text-xs text-muted">นำเข้าซ้ำได้ปลอดภัย — หมวดจับคู่ตามชื่อ งบจะถูกอัปเดตตามไฟล์</li>
          </ul>
        )}
      </Modal>
      <Modal
        open={!!plan}
        onClose={() => setPlan(null)}
        title="นำเข้ารายจ่าย"
        description={plan?.name}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPlan(null)}>
              ยกเลิก
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!plan?.toAdd.length}
              onClick={async () => {
                setBusy(true)
                try {
                  const n = await commitImport(plan!)
                  toast.success(`นำเข้า ${n} รายการแล้ว`)
                  setPlan(null)
                } catch (e) {
                  toast.error(e)
                } finally {
                  setBusy(false)
                }
              }}
            >
              นำเข้า {plan?.toAdd.length ?? 0} รายการ
            </Button>
          </>
        }
      >
        {plan && (
          <div className="grid gap-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge tone="success">ใหม่ {plan.toAdd.length}</Badge>
              <Badge>ซ้ำ (ข้าม) {plan.duplicates.length}</Badge>
              {plan.errors.length > 0 && <Badge tone="danger">อ่านไม่ได้ {plan.errors.length}</Badge>}
              <Badge tone="accent">รวม {fmtBaht(sumBaht(plan.toAdd.map((r) => r.amount)))} บาท</Badge>
            </div>
            {plan.unknownCategories.length > 0 && <p className="text-xs text-warning">ไม่พบหมวด: {plan.unknownCategories.join(', ')} → จะลงหมวด “อื่นๆ”</p>}
            {plan.errors.length > 0 && <p className="text-xs text-danger">{plan.errors.slice(0, 5).join(' · ')}</p>}
            <div className="max-h-72 overflow-auto rounded-lg border border-border">
              <table className="w-full text-xs">
                <tbody className="divide-y divide-border">
                  {plan.toAdd.slice(0, 200).map((r) => (
                    <tr key={r.line}>
                      <td className="px-3 py-1.5 whitespace-nowrap text-muted">{r.paidAt.replace('T', ' ')}</td>
                      <td className="px-2 py-1.5">{r.merchant}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{fmtBaht(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  )
}
