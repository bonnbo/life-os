import { useState, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'
import { GOAL_HORIZONS, GOAL_STATUSES, type Goal } from '@/domain/schemas'
import { GOAL_STATUS_LABEL, HORIZON_HINT, HORIZON_LABEL } from '@/domain/labels'
import { Field, Input, numOrNull, Select, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/Modal'
import { Button, Segmented } from '@/components/ui/primitives'
import { useToast } from '@/components/feedback'
import { useApp } from '@/app/AppProvider'
import { ValidationError } from '@/services/core'
import { createGoal, updateGoal } from '@/services/goals'

export function GoalFormModal({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: Partial<Goal> }) {
  if (!open) return null
  return <GoalFormInner onClose={onClose} initial={initial} />
}

function GoalFormInner({ onClose, initial }: { onClose: () => void; initial?: Partial<Goal> }) {
  const { today } = useApp()
  const toast = useToast()
  const editing = !!initial?.id
  const [v, setV] = useState({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    horizon: initial?.horizon ?? 'short',
    category: initial?.category ?? '',
    startDate: initial?.startDate ?? today,
    deadline: initial?.deadline ?? '',
    status: initial?.status ?? 'active',
    progressMode: initial?.progressMode ?? 'milestones',
    startValue: initial?.startValue?.toString() ?? '0',
    targetValue: initial?.targetValue?.toString() ?? '',
    unit: initial?.unit ?? '',
  })
  const [milestones, setMilestones] = useState<string[]>(['', ''])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((s) => ({ ...s, [k]: val }))
    setErrors((e) => ({ ...e, [k]: '' }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const startValue = numOrNull(v.startValue) ?? 0
    const payload: Partial<Goal> & { title: string } = {
      title: v.title,
      description: v.description,
      horizon: v.horizon,
      category: v.category,
      startDate: v.startDate,
      deadline: v.deadline || null,
      status: v.status,
      progressMode: v.progressMode,
      startValue,
      targetValue: numOrNull(v.targetValue),
      unit: v.unit,
    }
    if (!editing) payload.currentValue = startValue
    try {
      if (editing) await updateGoal(initial!.id!, payload)
      else await createGoal(payload, v.progressMode === 'milestones' ? milestones : [])
      toast.success(editing ? 'บันทึกเป้าหมายแล้ว' : 'สร้างเป้าหมายแล้ว')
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
      title={editing ? 'แก้ไขเป้าหมาย' : 'ตั้งเป้าหมายใหม่'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="primary" type="submit" form="goal-form" loading={saving}>
            บันทึก
          </Button>
        </>
      }
    >
      <form id="goal-form" onSubmit={submit} className="grid gap-4" noValidate>
        <Field label="เป้าหมาย" required error={errors.title}>
          {(id) => <Input id={id} data-autofocus value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="เช่น เก็บเงินฉุกเฉิน 100,000 บาท" invalid={!!errors.title} maxLength={150} />}
        </Field>
        <Field label="ระยะเวลา">
          <Segmented
            value={v.horizon}
            onChange={(x) => set('horizon', x)}
            options={GOAL_HORIZONS.map((h) => ({ value: h, label: `${HORIZON_LABEL[h]} · ${HORIZON_HINT[h]}` }))}
            className="w-full overflow-x-auto [&>button]:flex-1"
            size="sm"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="วันเริ่ม" error={errors.startDate}>
            {(id) => <Input id={id} type="date" value={v.startDate} onChange={(e) => set('startDate', e.target.value)} invalid={!!errors.startDate} />}
          </Field>
          <Field label="Deadline" error={errors.deadline}>
            {(id) => <Input id={id} type="date" value={v.deadline} onChange={(e) => set('deadline', e.target.value)} invalid={!!errors.deadline} />}
          </Field>
          <Field label="หมวดหมู่">
            {(id) => <Input id={id} value={v.category} onChange={(e) => set('category', e.target.value)} placeholder="เช่น การเงิน" maxLength={40} />}
          </Field>
        </div>
        {editing && (
          <Field label="สถานะ">
            {(id) => (
              <Select id={id} value={v.status} onChange={(e) => set('status', e.target.value as Goal['status'])}>
                {GOAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {GOAL_STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label="วัดความคืบหน้าแบบ">
          <Segmented
            value={v.progressMode}
            onChange={(x) => set('progressMode', x)}
            options={[
              { value: 'milestones', label: 'Milestones' },
              { value: 'numeric', label: 'ตัวเลข (เช่น เงิน, น้ำหนัก)' },
            ]}
            size="sm"
          />
        </Field>
        {v.progressMode === 'numeric' ? (
          <div className="grid grid-cols-3 gap-4">
            <Field label="ค่าเริ่มต้น">
              {(id) => <Input id={id} type="number" step="any" value={v.startValue} onChange={(e) => set('startValue', e.target.value)} />}
            </Field>
            <Field label="ค่าเป้าหมาย" required error={errors.targetValue}>
              {(id) => <Input id={id} type="number" step="any" value={v.targetValue} onChange={(e) => set('targetValue', e.target.value)} invalid={!!errors.targetValue} />}
            </Field>
            <Field label="หน่วย">
              {(id) => <Input id={id} value={v.unit} onChange={(e) => set('unit', e.target.value)} placeholder="บาท / กก." maxLength={20} />}
            </Field>
          </div>
        ) : (
          !editing && (
            <Field label="Milestones" hint="แบ่งเป้าหมายเป็นขั้นตอนย่อย (เพิ่ม/แก้ไขภายหลังได้)">
              <div className="grid gap-2">
                {milestones.map((m, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      value={m}
                      onChange={(e) => setMilestones((ms) => ms.map((x, j) => (j === i ? e.target.value : x)))}
                      placeholder={`Milestone ${i + 1}`}
                      aria-label={`Milestone ${i + 1}`}
                      maxLength={150}
                    />
                    <Button variant="ghost" size="icon" onClick={() => setMilestones((ms) => ms.filter((_, j) => j !== i))} aria-label="ลบ milestone">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setMilestones((ms) => [...ms, ''])}>
                  <Plus className="h-3.5 w-3.5" /> เพิ่ม milestone
                </Button>
              </div>
            </Field>
          )
        )}
        <Field label="รายละเอียด / เหตุผล">
          {(id) => <Textarea id={id} value={v.description} onChange={(e) => set('description', e.target.value)} rows={3} placeholder="ทำไมเป้าหมายนี้สำคัญ" />}
        </Field>
      </form>
    </Modal>
  )
}
