import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import { PRIORITIES, TASK_STATUSES, type Task } from '@/domain/schemas'
import { PRIORITY_LABEL, STATUS_LABEL } from '@/domain/labels'
import { Field, Input, Select, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/primitives'
import { useToast } from '@/components/feedback'
import { useApp } from '@/app/AppProvider'
import { ValidationError } from '@/services/core'
import { createTask, updateTask } from '@/services/tasks'

export type TaskDraft = Partial<Task>

export function TaskFormModal({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: TaskDraft }) {
  if (!open) return null
  return <TaskFormInner onClose={onClose} initial={initial} />
}

function TaskFormInner({ onClose, initial }: { onClose: () => void; initial?: TaskDraft }) {
  const { settings, today } = useApp()
  const toast = useToast()
  const editing = !!initial?.id
  const [v, setV] = useState({
    title: initial?.title ?? '',
    notes: initial?.notes ?? '',
    date: initial?.date === undefined ? today : (initial.date ?? ''),
    startTime: initial?.startTime ?? '',
    endTime: initial?.endTime ?? '',
    priority: initial?.priority ?? 'medium',
    status: initial?.status ?? 'pending',
    category: initial?.category ?? '',
    goalId: initial?.goalId ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const goals = useLiveQuery(() => db.goals.where('status').equals('active').toArray(), [])

  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((s) => ({ ...s, [k]: val }))
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const payload = {
      title: v.title,
      notes: v.notes,
      date: v.date || null,
      startTime: v.startTime || null,
      endTime: v.endTime || null,
      priority: v.priority,
      status: v.status,
      category: v.category,
      goalId: v.goalId || null,
    }
    try {
      if (editing) await updateTask(initial!.id!, payload)
      else await createTask(payload)
      toast.success(editing ? 'บันทึกการแก้ไขแล้ว' : 'เพิ่มงานแล้ว')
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
      title={editing ? 'แก้ไขงาน' : 'เพิ่มงานใหม่'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="primary" type="submit" form="task-form" loading={saving}>
            {editing ? 'บันทึก' : 'เพิ่มงาน'}
          </Button>
        </>
      }
    >
      <form id="task-form" onSubmit={submit} className="grid gap-4" noValidate>
        <Field label="ชื่องาน" required error={errors.title}>
          {(id) => (
            <Input id={id} data-autofocus value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="เช่น สรุปรายงานประจำสัปดาห์" invalid={!!errors.title} maxLength={200} />
          )}
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="วันที่" error={errors.date}>
            {(id) => <Input id={id} type="date" value={v.date} onChange={(e) => set('date', e.target.value)} invalid={!!errors.date} />}
          </Field>
          <Field label="เวลาเริ่ม" error={errors.startTime}>
            {(id) => <Input id={id} type="time" value={v.startTime} onChange={(e) => set('startTime', e.target.value)} invalid={!!errors.startTime} />}
          </Field>
          <Field label="เวลาสิ้นสุด" error={errors.endTime}>
            {(id) => <Input id={id} type="time" value={v.endTime} onChange={(e) => set('endTime', e.target.value)} invalid={!!errors.endTime} />}
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="ความสำคัญ">
            {(id) => (
              <Select id={id} value={v.priority} onChange={(e) => set('priority', e.target.value as Task['priority'])}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="สถานะ">
            {(id) => (
              <Select id={id} value={v.status} onChange={(e) => set('status', e.target.value as Task['status'])}>
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="หมวดหมู่" error={errors.category} hint="เลือกหรือพิมพ์หมวดใหม่">
            {(id) => (
              <>
                <Input id={id} list="task-cats" value={v.category} onChange={(e) => set('category', e.target.value)} placeholder="ไม่ระบุ" maxLength={40} />
                <datalist id="task-cats">
                  {settings.taskCategories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field label="เชื่อมกับเป้าหมาย">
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
        <Field label="รายละเอียด" error={errors.notes}>
          {(id) => <Textarea id={id} value={v.notes} onChange={(e) => set('notes', e.target.value)} placeholder="โน้ตเพิ่มเติม (ไม่บังคับ)" rows={3} />}
        </Field>
      </form>
    </Modal>
  )
}
