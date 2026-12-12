import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Trash2 } from 'lucide-react'
import { db } from '@/db/db'
import type { SelfCareItem } from '@/domain/life'
import { useApp } from '@/app/AppProvider'
import { useConfirm, useToast } from '@/components/feedback'
import { Button, CardSkeleton } from '@/components/ui/primitives'
import { Input } from '@/components/ui/form'
import { Panel, softCard, SoftBar, SoftHeader, STONE, Stepper, Tick } from '@/components/ui/soft'
import { isCareScheduled, selfCareStats } from '@/features/today/todayStats'
import { addDays, formatDate, relativeDay, weekdayLong, type LocalDate } from '@/lib/date'
import { cn } from '@/lib/utils'
import { createSelfCareItem, deleteSelfCareItem, toggleSelfCare } from '@/services/life'

const PRESETS = ['ผิวตอนเช้า', 'ผิวก่อนนอน', 'ผม', 'ฟัน', 'ร่างกาย']

export function SelfCarePage() {
  const { today } = useApp()
  const [date, setDate] = useState<LocalDate>(today)
  const [newGroup, setNewGroup] = useState('')
  const [firstStep, setFirstStep] = useState('')
  const toast = useToast()

  const data = useLiveQuery(async () => {
    const [items, logs] = await Promise.all([
      db.selfCareItems.orderBy('order').filter((i) => !i.archived).toArray(),
      db.selfCareLogs.where('date').between(addDays(date, -6), date, true, true).toArray(),
    ])
    return { items, logs }
  }, [date])

  if (!data) return <CardSkeleton rows={6} />
  const stats = selfCareStats(data.items, data.logs, date)
  const doneSet = new Set(data.logs.map((l) => `${l.itemId}|${l.date}`))
  const groups = [...new Set(data.items.map((i) => i.group))]

  async function addGroup(e: FormEvent) {
    e.preventDefault()
    const g = newGroup.trim()
    if (!g) return
    if (groups.includes(g)) return toast.error('มีรูทีนชื่อนี้แล้ว')
    if (!firstStep.trim()) return toast.error('ใส่ขั้นตอนแรกของรูทีนด้วยนะ')
    try {
      await createSelfCareItem({ group: g, name: firstStep })
      setNewGroup('')
      setFirstStep('')
    } catch (err) {
      toast.error(err)
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <SoftHeader
        title="Self-care"
        subtitle={`${weekdayLong(date)} · ${formatDate(date, 'medium')} · ${relativeDay(date, today)}`}
        actions={<Stepper label={formatDate(date, 'short')} onPrev={() => setDate(addDays(date, -1))} onNext={() => setDate(addDays(date, 1))} onReset={date !== today ? () => setDate(today) : undefined} />}
      />

      <section className={cn(softCard, 'mb-4 flex flex-wrap items-center gap-6 p-6')}>
        <div>
          <div className="text-5xl font-semibold tracking-tight tabular-nums">{stats.total ? Math.round((stats.done / stats.total) * 100) : 0}%</div>
          <p className="mt-1 text-xs text-muted">
            เสร็จ {stats.done} จาก {stats.total} ขั้นตอน
          </p>
        </div>
        <div className="grid min-w-[220px] flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {stats.groups.map((g, i) => (
            <div key={g.name}>
              <div className="mb-1 flex justify-between text-sm">
                <span>{g.name}</span>
                <span className="text-xs text-muted tabular-nums">
                  {g.done}/{g.total}
                </span>
              </div>
              <SoftBar value={g.done / g.total} color={STONE[i % 3]} />
            </div>
          ))}
        </div>
      </section>

      {groups.length === 0 ? (
        <section className={cn(softCard, 'p-8 text-center')}>
          <p className="font-medium">ยังไม่มีรูทีน</p>
          <p className="mt-1 text-sm text-muted">เริ่มจากรูทีนสำเร็จรูป แล้วแก้ไขขั้นตอนได้ภายหลัง</p>
          <Button className="mt-4" variant="primary" onClick={() => seedStarter().catch(toast.error)}>
            สร้างรูทีนเริ่มต้น
          </Button>
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <RoutineCard
              key={g}
              group={g}
              items={data.items.filter((i) => i.group === g)}
              date={date}
              isDone={(id, d) => doneSet.has(`${id}|${d}`)}
            />
          ))}
        </div>
      )}

      <form onSubmit={addGroup} className={cn(softCard, 'mt-4 flex flex-wrap items-center gap-2 p-4')}>
        <span className="text-sm font-medium">รูทีนใหม่</span>
        <Input className="max-w-xs flex-1" placeholder="เช่น ผม, ยืดเหยียด" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} list="care-presets" />
        <Input className="max-w-xs flex-1" placeholder="ขั้นตอนแรก" value={firstStep} onChange={(e) => setFirstStep(e.target.value)} />
        <datalist id="care-presets">
          {PRESETS.filter((p) => !groups.includes(p)).map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <Button type="submit" size="sm" variant="outline" disabled={!newGroup.trim() || !firstStep.trim()}>
          <Plus className="h-4 w-4" /> เพิ่มรูทีน
        </Button>
      </form>
    </div>
  )
}

async function seedStarter() {
  const starter: [string, string, string?][] = [
    ['ผิวตอนเช้า', 'ล้างหน้า'],
    ['ผิวตอนเช้า', 'โทนเนอร์ / เซรั่ม'],
    ['ผิวตอนเช้า', 'มอยส์เจอไรเซอร์'],
    ['ผิวตอนเช้า', 'กันแดด', 'ทาซ้ำตอนบ่ายถ้าออกแดด'],
    ['ผิวก่อนนอน', 'ล้างเครื่องสำอาง / คลีนซิ่ง'],
    ['ผิวก่อนนอน', 'ล้างหน้า'],
    ['ผิวก่อนนอน', 'เซรั่ม / ครีมบำรุง'],
    ['ร่างกาย', 'ยืดเหยียด 5 นาที'],
    ['ร่างกาย', 'อาบน้ำอุ่นก่อนนอน'],
  ]
  for (const [group, name, note] of starter) await createSelfCareItem({ group, name, note })
}

function RoutineCard({ group, items, date, isDone }: { group: string; items: SelfCareItem[]; date: LocalDate; isDone: (id: string, d: LocalDate) => boolean }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const todays = items.filter((i) => isCareScheduled(i, date))
  const done = todays.filter((i) => isDone(i.id, date)).length
  const last7 = Array.from({ length: 7 }, (_, k) => addDays(date, k - 6))

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    try {
      await createSelfCareItem({ group, name })
      setName('')
    } catch (err) {
      toast.error(err)
    }
  }

  async function remove(i: SelfCareItem) {
    const ok = await confirm({ title: 'ลบขั้นตอนนี้?', message: `“${i.name}” และประวัติการเช็กอินจะถูกลบ`, confirmLabel: 'ลบ', danger: true })
    if (ok) deleteSelfCareItem(i.id).catch(toast.error)
  }

  return (
    <Panel title={group} count={`${done}/${todays.length}`} onAdd={() => setAdding((a) => !a)} addLabel={`เพิ่มขั้นตอนใน ${group}`}>
      <ul className="space-y-1">
        {items.map((i, n) => {
          const scheduled = isCareScheduled(i, date)
          return (
            <li key={i.id} className={cn('group flex items-center gap-3 rounded-xl px-1 py-2 hover:bg-surface-2/60', !scheduled && 'opacity-50')}>
              <Tick done={isDone(i.id, date)} onClick={() => toggleSelfCare(i.id, date).catch(toast.error)} label={i.name} />
              <span className="w-4 shrink-0 text-xs text-muted tabular-nums">{n + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm">{i.name}</span>
                {i.note && <span className="block truncate text-xs text-muted">{i.note}</span>}
              </span>
              <span className="hidden gap-0.5 sm:flex" aria-label="7 วันล่าสุด">
                {last7.map((d) => (
                  <span key={d} className={cn('h-1.5 w-1.5 rounded-full', isDone(i.id, d) ? 'bg-[#7fae86]' : 'bg-surface-3')} title={formatDate(d, 'short')} />
                ))}
              </span>
              <button onClick={() => remove(i)} className="text-muted opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={`ลบ ${i.name}`}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          )
        })}
      </ul>
      {adding && (
        <form onSubmit={add} className="mt-2 flex gap-2">
          <Input autoFocus placeholder="ขั้นตอนใหม่" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" size="sm" variant="primary" disabled={!name.trim()}>
            เพิ่ม
          </Button>
        </form>
      )}
    </Panel>
  )
}
