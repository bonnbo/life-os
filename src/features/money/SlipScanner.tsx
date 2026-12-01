import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, ImageUp, LoaderCircle, ShieldCheck, SkipForward } from 'lucide-react'
import { db } from '@/db/db'
import type { Expense } from '@/domain/money'
import { useApp } from '@/app/AppProvider'
import { Badge, Button, Card, CardHeader, EmptyState } from '@/components/ui/primitives'
import { useToast } from '@/components/feedback'
import { fmtBaht, findCategory, guessCategoryName, looksLikePerson, sanitizePayee } from '@/lib/money'
import { errorMessage } from '@/lib/utils'
import { findBySlipRef } from '@/services/money'
import { ExpenseFields, type ExpenseDraft } from './ExpenseForm'
import { readSlip, terminateSlipReader, type SlipResult } from './slipReader'

interface Item {
  id: string
  file: File
  url: string
  state: 'queued' | 'reading' | 'ready' | 'error' | 'done' | 'skipped'
  progress: number
  result?: SlipResult
  duplicate?: Expense | null
  draft?: ExpenseDraft
  hiddenPerson?: boolean
  error?: string
}

export function SlipScanner() {
  const { today } = useApp()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [items, setItems] = useState<Item[]>([])
  const busy = useRef(false)
  const patch = (id: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)))

  // free memory / OCR worker when leaving the page
  useEffect(
    () => () => {
      terminateSlipReader().catch(() => undefined)
    },
    [],
  )
  useEffect(() => () => items.forEach((i) => URL.revokeObjectURL(i.url)), []) // eslint-disable-line react-hooks/exhaustive-deps

  // process the queue one slip at a time
  useEffect(() => {
    if (busy.current) return
    const next = items.find((i) => i.state === 'queued')
    if (!next) return
    busy.current = true
    patch(next.id, { state: 'reading', progress: 0 })
    ;(async () => {
      try {
        const r = await readSlip(next.file, today, (p) => patch(next.id, { progress: p }))
        const cats = await db.expenseCategories.toArray()
        const history = r.payee ? await db.expenses.filter((e) => e.merchant.toLowerCase() === r.payee!.toLowerCase()).last() : undefined
        const catName = guessCategoryName(r.payee ?? '')
        const categoryId = history?.categoryId ?? findCategory(cats, catName)?.id ?? ''
        const hiddenPerson = !!r.payee && looksLikePerson(r.payee)
        const duplicate = r.ref ? ((await findBySlipRef(r.ref)) ?? null) : null
        patch(next.id, {
          state: 'ready',
          result: r,
          duplicate,
          hiddenPerson,
          draft: {
            paidAt: r.date ? (r.time ? `${r.date}T${r.time}` : r.date) : today,
            amount: r.amount ?? undefined,
            categoryId,
            merchant: r.payee ? sanitizePayee(r.payee, catName) : '',
            paymentMethod: 'โอน/พร้อมเพย์',
            slipRef: r.ref,
            source: 'slip',
          },
        })
      } catch (e) {
        patch(next.id, { state: 'error', error: errorMessage(e) })
      } finally {
        busy.current = false
        setItems((xs) => [...xs]) // trigger next
      }
    })()
  }, [items, today])

  const add = (files: FileList | null) => {
    if (!files?.length) return
    const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (imgs.length < files.length) toast.info('ข้ามไฟล์ที่ไม่ใช่รูปภาพ')
    setItems((xs) => [...xs, ...imgs.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), state: 'queued' as const, progress: 0 }))])
    if (input.current) input.current.value = ''
  }

  const current = items.find((i) => i.state === 'ready' || i.state === 'error')
  const pending = items.filter((i) => i.state === 'queued' || i.state === 'reading').length
  const done = items.filter((i) => i.state === 'done').length

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="grid content-start gap-4">
        <Card className="p-5">
          <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => add(e.target.files)} aria-label="เลือกรูปสลิป" />
          <button
            onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              add(e.dataTransfer.files)
            }}
            className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border-strong p-8 text-center hover:border-accent hover:bg-accent-soft/20"
          >
            <ImageUp className="h-8 w-8 text-accent" />
            <span className="text-sm font-semibold">เลือกรูปสลิป (เลือกได้หลายรูป)</span>
            <span className="text-xs text-muted">ระบบอ่านวันเวลา ยอด ร้าน และเลขที่รายการให้ แล้วให้คุณตรวจก่อนบันทึก</span>
          </button>
          <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
            อ่านในเครื่องนี้ทั้งหมด ไม่อัปโหลดรูปไปไหน และไม่เก็บรูปสลิป · ครั้งแรกจะโหลดตัวอ่านภาษาไทยประมาณ 4–8 MB แล้วเก็บไว้ใช้ครั้งต่อไป
          </p>
        </Card>

        {current ? (
          <Card key={current.id}>
            <CardHeader
              title="ตรวจข้อมูลก่อนบันทึก"
              subtitle={current.state === 'error' ? 'อ่านสลิปไม่สำเร็จ — กรอกเองได้' : current.result?.refSource === 'qr' ? 'อ่านเลขอ้างอิงจาก QR แล้ว' : 'ตรวจทุกช่องให้ถูกต้อง'}
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    patch(current.id, { state: 'skipped' })
                  }}
                >
                  <SkipForward className="h-3.5 w-3.5" /> ข้าม
                </Button>
              }
            />
            <div className="grid gap-4 px-5 pb-5 md:grid-cols-[160px_1fr]">
              <img src={current.url} alt="สลิป" className="max-h-72 w-full rounded-lg border border-border object-contain md:max-h-none" />
              <div className="grid content-start gap-3">
                {current.duplicate && (
                  <div className="flex gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    สลิปนี้บันทึกไปแล้วเมื่อ {current.duplicate.paidAt.slice(0, 10)} ({fmtBaht(current.duplicate.amount)} บาท) — ระบบจะไม่บันทึกซ้ำ
                  </div>
                )}
                {current.hiddenPerson && <p className="rounded-lg bg-info-soft px-3 py-2 text-xs text-info">ผู้รับเป็นบุคคลธรรมดา — ระบบใช้คำอธิบายกลางๆ แทนชื่อ-นามสกุล แก้คำอธิบายได้ตามต้องการ</p>}
                {current.state === 'error' && <p className="text-xs text-danger">{current.error}</p>}
                {current.result && (
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <Badge tone={current.result.date ? 'success' : 'warning'}>วันที่ {current.result.date ? '✓' : '?'}</Badge>
                    <Badge tone={current.result.amount ? 'success' : 'warning'}>ยอด {current.result.amount ? '✓' : '?'}</Badge>
                    <Badge tone={current.result.ref ? 'success' : 'warning'}>เลขอ้างอิง {current.result.ref ? '✓' : '?'}</Badge>
                  </div>
                )}
                <ExpenseFields
                  key={current.id}
                  initial={current.draft ?? { paymentMethod: 'โอน/พร้อมเพย์', source: 'slip' }}
                  submitLabel={pending || items.some((i) => i.state === 'ready' && i.id !== current.id) ? 'บันทึก แล้วไปสลิปถัดไป' : 'บันทึก'}
                  onDone={() => patch(current.id, { state: 'done' })}
                />
              </div>
            </div>
          </Card>
        ) : pending ? (
          <Card className="flex items-center gap-3 p-5 text-sm">
            <LoaderCircle className="h-5 w-5 animate-spin text-accent" />
            กำลังอ่านสลิป… ({items.find((i) => i.state === 'reading') ? Math.round((items.find((i) => i.state === 'reading')!.progress || 0) * 100) : 0}%)
          </Card>
        ) : items.length ? (
          <Card>
            <EmptyState compact icon={<CheckCircle2 className="h-5 w-5 text-success" />} title={`เสร็จแล้ว · บันทึก ${done} สลิป`} action={<Button size="sm" onClick={() => setItems([])}>เริ่มชุดใหม่</Button>} />
          </Card>
        ) : null}
      </div>

      <Card className="self-start">
        <CardHeader title="คิวสลิป" subtitle={items.length ? `${items.length} รูป` : 'ยังไม่มี'} />
        <ul className="grid gap-1 px-3 pb-3">
          {items.map((i, n) => (
            <li key={i.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs">
              <img src={i.url} alt="" className="h-9 w-7 rounded object-cover" />
              <span className="flex-1">สลิป {n + 1}</span>
              <Badge tone={i.state === 'done' ? 'success' : i.state === 'error' ? 'danger' : i.state === 'ready' ? 'accent' : 'neutral'}>
                {{ queued: 'รอ', reading: `อ่าน ${Math.round(i.progress * 100)}%`, ready: 'รอตรวจ', error: 'อ่านไม่ได้', done: 'บันทึกแล้ว', skipped: 'ข้าม' }[i.state]}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
