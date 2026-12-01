import { useEffect, useState, type FormEvent } from 'react'
import { db } from '@/db/db'
import type { HealthLog } from '@/domain/schemas'
import { Field, Input, numOrNull, ScalePicker, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/Modal'
import { Button, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/feedback'
import { useApp } from '@/app/AppProvider'
import { ValidationError } from '@/services/core'
import { upsertHealthLog } from '@/services/health'
import { formatDate } from '@/lib/date'

type FormState = {
  sleepHours: string
  sleepQuality: number | null
  energy: number | null
  focus: number | null
  mentalFatigue: number | null
  weight: string
  exerciseMinutes: string
  exerciseType: string
  restMinutes: string
  notes: string
}

function toForm(l?: HealthLog): FormState {
  return {
    sleepHours: l?.sleepHours?.toString() ?? '',
    sleepQuality: l?.sleepQuality ?? null,
    energy: l?.energy ?? null,
    focus: l?.focus ?? null,
    mentalFatigue: l?.mentalFatigue ?? null,
    weight: l?.weight?.toString() ?? '',
    exerciseMinutes: l?.exerciseMinutes?.toString() ?? '',
    exerciseType: l?.exerciseType ?? '',
    restMinutes: l?.restMinutes?.toString() ?? '',
    notes: l?.notes ?? '',
  }
}

export function HealthFormModal({ open, onClose, date }: { open: boolean; onClose: () => void; date?: string }) {
  if (!open) return null
  return <HealthFormInner onClose={onClose} initialDate={date} />
}

function HealthFormInner({ onClose, initialDate }: { onClose: () => void; initialDate?: string }) {
  const { today } = useApp()
  const toast = useToast()
  const [date, setDate] = useState(initialDate ?? today)
  const [v, setV] = useState<FormState | null>(null)
  const [exists, setExists] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let alive = true
    setV(null)
    db.healthLogs
      .where('date')
      .equals(date)
      .first()
      .then((l) => {
        if (!alive) return
        setExists(!!l)
        setV(toForm(l))
      })
    return () => {
      alive = false
    }
  }, [date])

  const set = <K extends keyof FormState>(k: K, val: FormState[K]) => {
    setV((s) => (s ? { ...s, [k]: val } : s))
    setErrors((e) => ({ ...e, [k]: '' }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!v) return
    if (date > today) {
      setErrors({ date: 'บันทึกล่วงหน้าไม่ได้' })
      return
    }
    setSaving(true)
    try {
      await upsertHealthLog(date, {
        sleepHours: numOrNull(v.sleepHours),
        sleepQuality: v.sleepQuality,
        energy: v.energy,
        focus: v.focus,
        mentalFatigue: v.mentalFatigue,
        weight: numOrNull(v.weight),
        exerciseMinutes: numOrNull(v.exerciseMinutes),
        exerciseType: v.exerciseType,
        restMinutes: numOrNull(v.restMinutes),
        notes: v.notes,
      })
      toast.success(`บันทึกสุขภาพ ${formatDate(date, 'short')} แล้ว`)
      onClose()
    } catch (err) {
      if (err instanceof ValidationError) setErrors(err.fields)
      else toast.error(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Daily Health Check-in"
      description={exists ? 'มีบันทึกของวันนี้แล้ว — กำลังแก้ไข' : 'บันทึกสั้นๆ ไม่ถึง 1 นาที (เว้นว่างช่องที่ไม่ต้องการได้)'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="primary" type="submit" form="health-form" loading={saving} disabled={!v}>
            บันทึก
          </Button>
        </>
      }
    >
      <form id="health-form" onSubmit={submit} className="grid gap-5" noValidate>
        <Field label="วันที่" error={errors.date} className="max-w-[200px]">
          {(id) => <Input id={id} type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />}
        </Field>
        {!v ? (
          <div className="grid gap-3">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : (
          <>
            <section className="grid gap-4">
              <h4 className="text-xs font-semibold tracking-wide text-muted uppercase">การนอน</h4>
              <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
                <Field label="ชั่วโมงการนอน" error={errors.sleepHours}>
                  {(id) => (
                    <Input id={id} type="number" inputMode="decimal" step="0.25" min={0} max={24} value={v.sleepHours} onChange={(e) => set('sleepHours', e.target.value)} placeholder="7.5" invalid={!!errors.sleepHours} />
                  )}
                </Field>
                <Field label="คุณภาพการนอน (1–5)" error={errors.sleepQuality}>
                  <ScalePicker ariaLabel="คุณภาพการนอน" min={1} max={5} value={v.sleepQuality} onChange={(x) => set('sleepQuality', x)} labels={['แย่มาก', 'ดีมาก']} />
                </Field>
              </div>
            </section>
            <section className="grid gap-4">
              <h4 className="text-xs font-semibold tracking-wide text-muted uppercase">พลังงานและสมอง</h4>
              <Field label="ระดับพลังงาน (1–10)" error={errors.energy}>
                <ScalePicker ariaLabel="ระดับพลังงาน" value={v.energy} onChange={(x) => set('energy', x)} labels={['หมดแรง', 'เต็มที่']} />
              </Field>
              <Field label="ระดับสมาธิ (1–10)" error={errors.focus}>
                <ScalePicker ariaLabel="ระดับสมาธิ" value={v.focus} onChange={(x) => set('focus', x)} labels={['วอกแวก', 'โฟกัสสุด']} />
              </Field>
              <Field label="ความเหนื่อยล้าทางความคิด (1–10)" error={errors.mentalFatigue}>
                <ScalePicker ariaLabel="ความเหนื่อยล้าทางความคิด" value={v.mentalFatigue} onChange={(x) => set('mentalFatigue', x)} labels={['สดชื่น', 'ล้ามาก']} />
              </Field>
            </section>
            <section className="grid gap-4">
              <h4 className="text-xs font-semibold tracking-wide text-muted uppercase">ร่างกาย</h4>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Field label="น้ำหนัก (กก.)" error={errors.weight}>
                  {(id) => <Input id={id} type="number" inputMode="decimal" step="0.1" value={v.weight} onChange={(e) => set('weight', e.target.value)} invalid={!!errors.weight} />}
                </Field>
                <Field label="ออกกำลังกาย (นาที)" error={errors.exerciseMinutes}>
                  {(id) => <Input id={id} type="number" inputMode="numeric" min={0} value={v.exerciseMinutes} onChange={(e) => set('exerciseMinutes', e.target.value)} invalid={!!errors.exerciseMinutes} />}
                </Field>
                <Field label="ประเภท">
                  {(id) => <Input id={id} value={v.exerciseType} onChange={(e) => set('exerciseType', e.target.value)} placeholder="วิ่ง, เวท…" maxLength={60} />}
                </Field>
                <Field label="พักผ่อน (นาที)" error={errors.restMinutes} hint="งีบ, สมาธิ, พักจริงจัง">
                  {(id) => <Input id={id} type="number" inputMode="numeric" min={0} value={v.restMinutes} onChange={(e) => set('restMinutes', e.target.value)} invalid={!!errors.restMinutes} />}
                </Field>
              </div>
            </section>
            <Field label="บันทึกเพิ่มเติม">
              {(id) => <Textarea id={id} value={v.notes} onChange={(e) => set('notes', e.target.value)} rows={2} placeholder="วันนี้รู้สึกอย่างไร" />}
            </Field>
          </>
        )}
      </form>
    </Modal>
  )
}
