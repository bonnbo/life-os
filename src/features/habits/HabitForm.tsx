import { useState, type FormEvent } from 'react'
import type { Habit } from '@/domain/schemas'
import { Field, Input, Switch, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/primitives'
import { useToast } from '@/components/feedback'
import { ValidationError } from '@/services/core'
import { createHabit, updateHabit } from '@/services/habits'
import { weekdayShort } from '@/lib/date'
import { cn } from '@/lib/utils'

const COLORS = ['#8b7cf6', '#338ced', '#00a888', '#0aac23', '#d28e05', '#e76624', '#e24d8b', '#eb6263']
const ICONS = ['✅', '😴', '🏃', '💧', '📚', '☕', '👀', '🧠', '🧘', '🥗', '💪', '✍️', '🎯', '🎸', '💰', '🌱']

export const HABIT_PRESETS: Partial<Habit>[] = [
  { name: 'นอนให้เพียงพอ (7 ชม.+)', icon: '😴', color: '#338ced' },
  { name: 'ออกกำลังกาย', icon: '🏃', color: '#0aac23', days: [1, 3, 5] },
  { name: 'ดื่มน้ำ', icon: '💧', color: '#00a888', target: 8, unit: 'แก้ว' },
  { name: 'อ่านหนังสือ', icon: '📚', color: '#8b7cf6', description: 'อย่างน้อย 15 นาที' },
  { name: 'ไม่ดื่มกาแฟเกิน 1 แก้ว', icon: '☕', color: '#d28e05', isAvoid: true },
  { name: 'พักสายตาทุกชั่วโมง', icon: '👀', color: '#e24d8b', target: 4, unit: 'ครั้ง', days: [1, 2, 3, 4, 5] },
  { name: 'ฝึกทักษะใหม่', icon: '🧠', color: '#e76624' },
]

export function HabitFormModal({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: Partial<Habit> }) {
  if (!open) return null
  return <HabitFormInner onClose={onClose} initial={initial} />
}

function HabitFormInner({ onClose, initial }: { onClose: () => void; initial?: Partial<Habit> }) {
  const toast = useToast()
  const editing = !!initial?.id
  const [v, setV] = useState({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    icon: initial?.icon ?? '✅',
    color: initial?.color ?? COLORS[0],
    days: initial?.days ?? [0, 1, 2, 3, 4, 5, 6],
    target: initial?.target ?? 1,
    unit: initial?.unit ?? '',
    isAvoid: initial?.isAvoid ?? false,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((s) => ({ ...s, [k]: val }))
    setErrors((e) => ({ ...e, [k]: '' }))
  }

  const applyPreset = (p: Partial<Habit>) =>
    setV((s) => ({
      ...s,
      name: p.name ?? s.name,
      icon: p.icon ?? s.icon,
      color: p.color ?? s.color,
      description: p.description ?? '',
      target: p.target ?? 1,
      unit: p.unit ?? '',
      days: p.days ?? [0, 1, 2, 3, 4, 5, 6],
      isAvoid: p.isAvoid ?? false,
    }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = { ...v, target: Number(v.target) || 1, days: [...v.days].sort() }
      if (editing) await updateHabit(initial!.id!, payload)
      else await createHabit(payload)
      toast.success(editing ? 'บันทึกนิสัยแล้ว' : 'สร้างนิสัยใหม่แล้ว')
      onClose()
    } catch (err) {
      if (err instanceof ValidationError) setErrors(err.fields)
      else toast.error(err)
    } finally {
      setSaving(false)
    }
  }

  const toggleDay = (d: number) => set('days', v.days.includes(d) ? v.days.filter((x) => x !== d) : [...v.days, d])
  const order = [1, 2, 3, 4, 5, 6, 0]

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? 'แก้ไขนิสัย' : 'สร้างนิสัยใหม่'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="primary" type="submit" form="habit-form" loading={saving}>
            บันทึก
          </Button>
        </>
      }
    >
      <form id="habit-form" onSubmit={submit} className="grid gap-4" noValidate>
        {!editing && (
          <div>
            <p className="mb-2 text-xs font-medium text-fg-2">เริ่มจากตัวอย่าง</p>
            <div className="flex flex-wrap gap-1.5">
              {HABIT_PRESETS.map((p) => (
                <button
                  type="button"
                  key={p.name}
                  onClick={() => applyPreset(p)}
                  className="rounded-full border border-border px-2.5 py-1 text-xs text-fg-2 hover:border-accent hover:text-fg"
                >
                  {p.icon} {p.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <Field label="ชื่อนิสัย" required error={errors.name}>
          {(id) => <Input id={id} data-autofocus value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="เช่น อ่านหนังสือ 15 นาที" invalid={!!errors.name} maxLength={80} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ไอคอน">
            <div className="flex flex-wrap gap-1">
              {ICONS.map((i) => (
                <button
                  type="button"
                  key={i}
                  onClick={() => set('icon', i)}
                  aria-label={`ไอคอน ${i}`}
                  aria-pressed={v.icon === i}
                  className={cn('grid h-8 w-8 place-items-center rounded-md border text-base', v.icon === i ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-surface-2')}
                >
                  {i}
                </button>
              ))}
            </div>
          </Field>
          <Field label="สี">
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => set('color', c)}
                  aria-label={`สี ${c}`}
                  aria-pressed={v.color === c}
                  className={cn('h-7 w-7 rounded-full ring-offset-2 ring-offset-surface', v.color === c && 'ring-2 ring-fg')}
                  style={{ background: c }}
                />
              ))}
            </div>
          </Field>
        </div>
        <Field label="วันที่ต้องทำ" error={errors.days}>
          <div className="flex gap-1">
            {order.map((d) => (
              <button
                type="button"
                key={d}
                onClick={() => toggleDay(d)}
                aria-pressed={v.days.includes(d)}
                className={cn(
                  'h-9 flex-1 rounded-md border text-xs font-medium',
                  v.days.includes(d) ? 'border-accent bg-accent text-accent-fg' : 'border-border text-muted hover:bg-surface-2',
                )}
              >
                {weekdayShort(d)}
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex gap-2 text-xs">
            <button type="button" className="text-accent hover:underline" onClick={() => set('days', [0, 1, 2, 3, 4, 5, 6])}>
              ทุกวัน
            </button>
            <button type="button" className="text-accent hover:underline" onClick={() => set('days', [1, 2, 3, 4, 5])}>
              จันทร์–ศุกร์
            </button>
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="เป้าหมายต่อวัน" error={errors.target} hint="จำนวนครั้งที่นับว่าสำเร็จ">
            {(id) => <Input id={id} type="number" min={1} max={100} value={v.target} onChange={(e) => set('target', Number(e.target.value))} />}
          </Field>
          <Field label="หน่วย" hint="เช่น แก้ว, นาที, หน้า">
            {(id) => <Input id={id} value={v.unit} onChange={(e) => set('unit', e.target.value)} maxLength={20} placeholder="ครั้ง" />}
          </Field>
        </div>
        <Switch
          checked={v.isAvoid}
          onChange={(x) => set('isAvoid', x)}
          label="นิสัยที่ต้องการลด / เลี่ยง"
          description="เช็กอินเมื่อคุณ 'ทำได้' คือหลีกเลี่ยงสำเร็จในวันนั้น เช่น ลดการดื่มกาแฟ"
        />
        <Field label="คำอธิบาย">
          {(id) => <Textarea id={id} value={v.description} onChange={(e) => set('description', e.target.value)} rows={2} placeholder="ทำไมนิสัยนี้สำคัญกับคุณ (ไม่บังคับ)" />}
        </Field>
      </form>
    </Modal>
  )
}
