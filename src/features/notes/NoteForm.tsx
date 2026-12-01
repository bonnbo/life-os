import { useState, type FormEvent } from 'react'
import { Star } from 'lucide-react'
import { NOTE_TYPES, type Note } from '@/domain/schemas'
import { NOTE_TYPE_LABEL } from '@/domain/labels'
import { Field, Input, Switch, Textarea } from '@/components/ui/form'
import { Modal } from '@/components/ui/Modal'
import { Button, Segmented } from '@/components/ui/primitives'
import { useToast } from '@/components/feedback'
import { useApp } from '@/app/AppProvider'
import { ValidationError } from '@/services/core'
import { createNote, normalizeTags, updateNote } from '@/services/notes'
import { cn } from '@/lib/utils'

export function NoteFormModal({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: Partial<Note> }) {
  if (!open) return null
  return <NoteFormInner onClose={onClose} initial={initial} />
}

function NoteFormInner({ onClose, initial }: { onClose: () => void; initial?: Partial<Note> }) {
  const { today } = useApp()
  const toast = useToast()
  const editing = !!initial?.id
  const [v, setV] = useState({
    title: initial?.title ?? '',
    content: initial?.content ?? '',
    type: initial?.type ?? 'note',
    category: initial?.category ?? '',
    tags: (initial?.tags ?? []).join(', '),
    favorite: initial?.favorite ?? false,
    pinnedToDashboard: initial?.pinnedToDashboard ?? false,
    date: initial?.date ?? today,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((s) => ({ ...s, [k]: val }))
    setErrors({})
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const payload = { ...v, tags: normalizeTags(v.tags) }
    try {
      if (editing) await updateNote(initial!.id!, payload)
      else await createNote(payload)
      toast.success(editing ? 'บันทึกโน้ตแล้ว' : 'เก็บโน้ตแล้ว')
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
      title={editing ? 'แก้ไขโน้ต' : 'บันทึกใหม่'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="primary" type="submit" form="note-form" loading={saving}>
            บันทึก
          </Button>
        </>
      }
    >
      <form
        id="note-form"
        onSubmit={submit}
        className="grid gap-4"
        noValidate
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e)
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented value={v.type} onChange={(x) => set('type', x)} options={NOTE_TYPES.map((t) => ({ value: t, label: NOTE_TYPE_LABEL[t] }))} size="sm" className="max-w-full overflow-x-auto" />
          <button
            type="button"
            onClick={() => set('favorite', !v.favorite)}
            aria-pressed={v.favorite}
            className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs', v.favorite ? 'text-warning' : 'text-muted hover:text-fg')}
          >
            <Star className={cn('h-4 w-4', v.favorite && 'fill-current')} /> รายการโปรด
          </button>
        </div>
        <Field error={errors.title}>
          <Input value={v.title} onChange={(e) => set('title', e.target.value)} placeholder="หัวข้อ" aria-label="หัวข้อ" className="text-base font-medium" maxLength={200} invalid={!!errors.title} />
        </Field>
        <Field error={errors.content}>
          <Textarea
            data-autofocus
            value={v.content}
            onChange={(e) => set('content', e.target.value)}
            placeholder={v.type === 'learning' ? 'วันนี้ได้เรียนรู้อะไร…' : v.type === 'idea' ? 'ไอเดียของคุณ…' : 'เขียนอะไรก็ได้…'}
            aria-label="เนื้อหา"
            rows={8}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="หมวดหมู่">
            {(id) => <Input id={id} value={v.category} onChange={(e) => set('category', e.target.value)} placeholder="เช่น การทำงาน" maxLength={40} />}
          </Field>
          <Field label="แท็ก" hint="คั่นด้วยเครื่องหมายจุลภาค">
            {(id) => <Input id={id} value={v.tags} onChange={(e) => set('tags', e.target.value)} placeholder="productivity, excel" />}
          </Field>
          <Field label="วันที่" error={errors.date}>
            {(id) => <Input id={id} type="date" value={v.date} onChange={(e) => set('date', e.target.value)} />}
          </Field>
        </div>
        <Switch checked={v.pinnedToDashboard} onChange={(x) => set('pinnedToDashboard', x)} label="ปักหมุดไว้บน Dashboard" />
        <p className="text-[11px] text-muted">กด Ctrl/⌘ + Enter เพื่อบันทึกเร็ว</p>
      </form>
    </Modal>
  )
}
