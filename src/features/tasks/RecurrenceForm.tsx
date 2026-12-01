import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import { PRIORITIES, type Priority, type Recurrence } from '@/domain/schemas'
import { PRIORITY_LABEL } from '@/domain/labels'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/primitives'
import { useToast } from '@/components/feedback'
import { useApp } from '@/app/AppProvider'
import { ValidationError } from '@/services/core'
import { createRecurrence, updateRecurrence } from '@/services/recurrences'
import { RecurrenceFields, type RepeatValue } from './RecurrenceFields'

export function RecurrenceFormModal({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: Partial<Recurrence> }) {
  if (!open) return null
  return <Inner onClose={onClose} initial={initial} />
}

function Inner({ onClose, initial }: { onClose: () => void; initial?: Partial<Recurrence> }) {
  const { today, settings } = useApp()
  const toast = useToast()
  const editing = !!initial?.id
  const goals = useLiveQuery(() => db.goals.where('status').equals('active').toArray(), [])
  const [v, setV] = useState({
    title: initial?.title ?? '',
    notes: initial?.notes ?? '',
    priority: (initial?.priority ?? 'medium') as Priority,
    category: initial?.category ?? '',
    goalId: initial?.goalId ?? '',
    startTime: initial?.startTime ?? '',
    endTime: initial?.endTime ?? '',
    startDate: initial?.startDate ?? today,
  })
  const [repeat, setRepeat] = useState<RepeatValue>({
    freq: initial?.freq ?? 'daily',
    interval: initial?.interval ?? 1,
    weekDays: initial?.weekDays ?? [],
    endDate: initial?.endDate ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((s) => ({ ...s, [k]: val }))
    setErrors((e) => ({ ...e, [k]: '' }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (repeat.freq === 'none') return
    setSaving(true)
    const payload = {
      ...v,
      goalId: v.goalId || null,
      startTime: v.startTime || null,
      endTime: v.endTime || null,
      freq: repeat.freq,
      interval: repeat.interval,
      weekDays: repeat.weekDays,
      endDate: repeat.endDate || null,
    }
    try {
      if (editing) await updateRecurrence(initial!.id!, payload)
      else await createRecurrence(payload)
      toast.success(editing ? 'บันทึกงานประจำแล้ว — อัปเดตงานในอนาคตให้แล้ว' : 'สร้างงานประจำแล้ว')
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
      title={editing ? 'แก้ไขงานประจำ (ทั้งชุด)' : 'งานประจำใหม่'}
      description={editing ? 'งานที่ยังไม่ได้เริ่มในอนาคตจะถูกสร้างใหม่ตามการตั้งค่านี้ · ประวัติที่ทำแล้วไม่เปลี่ยน' : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="primary" type="submit" form="recurrence-form" loading={saving}>
            บันทึก
          </Button>
        </>
      }
    >
      <form id="recurrence-form" onSubmit={submit} className="grid gap-4" noValidate>
        <Field label="ชื่องาน" required error={errors.title}>
          {(id) => <Input id={id} data-autofocus value={v.title} onChange={(e) => set('title', e.target.value)} invalid={!!errors.title} maxLength={200} placeholder="เช่น สรุปยอดผลิตประจำวัน" />}
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="เริ่มวันที่" error={errors.startDate}>
            {(id) => <Input id={id} type="date" value={v.startDate} onChange={(e) => set('startDate', e.target.value)} />}
          </Field>
          <Field label="เวลาเริ่ม" error={errors.startTime}>
            {(id) => <Input id={id} type="time" value={v.startTime} onChange={(e) => set('startTime', e.target.value)} invalid={!!errors.startTime} />}
          </Field>
          <Field label="เวลาสิ้นสุด" error={errors.endTime}>
            {(id) => <Input id={id} type="time" value={v.endTime} onChange={(e) => set('endTime', e.target.value)} invalid={!!errors.endTime} />}
          </Field>
        </div>
        <RecurrenceFields value={repeat} onChange={setRepeat} startDate={v.startDate} errors={errors} allowNone={false} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="ความสำคัญ">
            {(id) => (
              <Select id={id} value={v.priority} onChange={(e) => set('priority', e.target.value as Priority)}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="หมวดหมู่">
            {(id) => (
              <>
                <Input id={id} list="rec-cats" value={v.category} onChange={(e) => set('category', e.target.value)} maxLength={40} />
                <datalist id="rec-cats">
                  {settings.taskCategories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field label="เป้าหมาย">
            {(id) => (
              <Select id={id} value={v.goalId} onChange={(e) => set('goalId', e.target.value)}>
                <option value="">— ไม่เชื่อม —</option>
                {goals?.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="รายละเอียด">
          {(id) => <Textarea id={id} rows={2} value={v.notes} onChange={(e) => set('notes', e.target.value)} />}
        </Field>
      </form>
    </Modal>
  )
}
