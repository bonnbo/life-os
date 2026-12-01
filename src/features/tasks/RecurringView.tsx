import { useLiveQuery } from 'dexie-react-hooks'
import { Clock, Pause, Pencil, Play, Plus, Repeat, Trash2 } from 'lucide-react'
import { db } from '@/db/db'
import { PRIORITY_LABEL } from '@/domain/labels'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { Badge, Button, Card, CardSkeleton, EmptyState } from '@/components/ui/primitives'
import { useConfirm, useToast } from '@/components/feedback'
import { describeRecurrence, nextOccurrence } from '@/lib/recurrence'
import { addDays, formatDate, relativeDay } from '@/lib/date'
import { cn, pct } from '@/lib/utils'
import { deleteRecurrence, setRecurrenceActive } from '@/services/recurrences'
import { PRIORITY_TONE } from './TaskItem'

export function RecurringView() {
  const { today } = useApp()
  const dialogs = useDialogs()
  const toast = useToast()
  const confirm = useConfirm()
  const rules = useLiveQuery(() => db.recurrences.toArray(), [])
  const tasks = useLiveQuery(() => db.tasks.where('seriesId').notEqual('').toArray(), [])

  if (!rules || !tasks) return <Card><CardSkeleton rows={4} /></Card>

  const from30 = addDays(today, -29)
  const stats = (id: string) => {
    const past = tasks.filter((t) => t.seriesId === id && t.date && t.date >= from30 && t.date <= today)
    const done = past.filter((t) => t.status === 'completed').length
    return { done, total: past.length }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
        <div>
          <h3 className="text-sm font-semibold">งานประจำ ({rules.length})</h3>
          <p className="text-xs text-muted">ระบบสร้างงานล่วงหน้า 30 วันให้อัตโนมัติ · ลบทีละครั้งได้โดยไม่กระทบทั้งชุด</p>
        </div>
        <Button variant="primary" size="sm" onClick={() => dialogs.openRecurrence()}>
          <Plus className="h-4 w-4" /> งานประจำใหม่
        </Button>
      </div>
      {rules.length === 0 ? (
        <EmptyState
          icon={<Repeat className="h-6 w-6" />}
          title="ยังไม่มีงานประจำ"
          description="เช่น สรุปยอดผลิตทุกวันทำงาน 08:30, ประชุมทีมทุกวันจันทร์, ปิดยอดสต็อกทุกสิ้นเดือน"
          action={
            <Button variant="primary" size="sm" onClick={() => dialogs.openRecurrence()}>
              <Plus className="h-4 w-4" /> สร้างงานประจำ
            </Button>
          }
        />
      ) : (
        <ul className="divide-y divide-border">
          {[...rules]
            .sort((a, b) => Number(b.active) - Number(a.active) || a.title.localeCompare(b.title, 'th'))
            .map((r) => {
              const s = stats(r.id)
              const next = r.active ? nextOccurrence(r, today) : null
              const ended = r.endDate && r.endDate < today
              return (
                <li key={r.id} className={cn('flex flex-wrap items-center gap-3 px-4 py-3', !r.active && 'opacity-60')}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
                    <Repeat className="h-4 w-4" />
                  </span>
                  <button className="min-w-0 flex-1 text-left" onClick={() => dialogs.openRecurrence(r)}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-fg">{r.title}</span>
                      <Badge tone={PRIORITY_TONE[r.priority]}>{PRIORITY_LABEL[r.priority]}</Badge>
                      {!r.active && <Badge>หยุดชั่วคราว</Badge>}
                      {ended && <Badge>สิ้นสุดแล้ว</Badge>}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
                      <span>{describeRecurrence(r)}</span>
                      {r.startTime && (
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-3 w-3" />
                          {r.startTime}
                          {r.endTime && `–${r.endTime}`}
                        </span>
                      )}
                      {next && <span>ครั้งถัดไป: {relativeDay(next, today)}</span>}
                      {r.endDate && <span>ถึง {formatDate(r.endDate)}</span>}
                      <span>30 วันล่าสุด: {s.total ? `${s.done}/${s.total} (${pct(s.done / s.total)})` : '–'}</span>
                    </div>
                  </button>
                  <div className="flex items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      title={r.active ? 'หยุดชั่วคราว' : 'เริ่มใหม่'}
                      aria-label={r.active ? `หยุด ${r.title} ชั่วคราว` : `เริ่ม ${r.title} ใหม่`}
                      onClick={() => setRecurrenceActive(r.id, !r.active).then(() => toast.success(r.active ? 'หยุดงานประจำชั่วคราวแล้ว' : 'เริ่มงานประจำอีกครั้ง'), toast.error)}
                    >
                      {r.active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`แก้ไข ${r.title}`} onClick={() => dialogs.openRecurrence(r)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`ลบ ${r.title}`}
                      className="hover:text-danger"
                      onClick={async () => {
                        const ok = await confirm({
                          title: 'ลบงานประจำนี้?',
                          message: `“${r.title}” จะหยุดสร้างงานใหม่ และงานในอนาคตที่ยังไม่ได้เริ่มจะถูกลบ — งานที่ทำไปแล้วยังอยู่เป็นประวัติ`,
                          confirmLabel: 'ลบงานประจำ',
                          danger: true,
                        })
                        if (ok) deleteRecurrence(r.id).then(() => toast.success('ลบงานประจำแล้ว'), toast.error)
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              )
            })}
        </ul>
      )}
    </Card>
  )
}
