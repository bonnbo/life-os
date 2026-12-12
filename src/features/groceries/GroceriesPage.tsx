import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { db } from '@/db/db'
import { MEAL_LABEL, MEAL_SLOTS, type GroceryItem, type Meal, type MealSlot } from '@/domain/life'
import { useApp } from '@/app/AppProvider'
import { useToast } from '@/components/feedback'
import { Button, CardSkeleton } from '@/components/ui/primitives'
import { Input } from '@/components/ui/form'
import { Panel, SoftHeader, Stepper, Tick } from '@/components/ui/soft'
import { addDays, eachDay, formatDate, startOfWeek, type LocalDate } from '@/lib/date'
import { cn } from '@/lib/utils'
import { clearBoughtGroceries, createGrocery, deleteGrocery, setMeal, updateGrocery } from '@/services/life'

const SECTIONS = ['ผัก & ผลไม้', 'เนื้อสัตว์', 'ของแห้ง', 'นม & ไข่', 'ของใช้']
const OTHER = 'อื่นๆ'

export function GroceriesPage() {
  const { today, settings } = useApp()
  const [weekStart, setWeekStart] = useState(startOfWeek(today, settings.weekStartsOn))
  const weekEnd = addDays(weekStart, 6)

  const data = useLiveQuery(async () => {
    const [items, meals] = await Promise.all([db.groceryItems.toArray(), db.meals.where('date').between(weekStart, weekEnd, true, true).toArray()])
    return { items, meals }
  }, [weekStart])

  if (!data) return <CardSkeleton rows={6} />

  return (
    <div className="mx-auto max-w-6xl">
      <SoftHeader title="Groceries" subtitle="รายการซื้อของ และแผนมื้ออาหารประจำสัปดาห์" />
      <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
        <GroceryList items={data.items} />
        <Panel
          title="มื้ออาหารสัปดาห์นี้"
          action={
            <Stepper
              label={`${formatDate(weekStart, 'short')} – ${formatDate(weekEnd, 'short')}`}
              onPrev={() => setWeekStart(addDays(weekStart, -7))}
              onNext={() => setWeekStart(addDays(weekStart, 7))}
            />
          }
        >
          <MealGrid days={eachDay(weekStart, weekEnd)} meals={data.meals} today={today} />
          <p className="mt-3 text-xs text-muted">พิมพ์เมนูในช่อง แล้วคลิกที่อื่นเพื่อบันทึก · ลบข้อความทั้งหมดเพื่อล้างช่อง</p>
        </Panel>
      </div>
    </div>
  )
}

function GroceryList({ items }: { items: GroceryItem[] }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [qty, setQty] = useState('')
  const [section, setSection] = useState('')
  const open = items.filter((i) => !i.done)
  const bought = items.filter((i) => i.done)
  const sections = [...new Set([...SECTIONS, ...items.map((i) => i.section || OTHER)])].filter((s) => open.some((i) => (i.section || OTHER) === s))

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    try {
      await createGrocery({ name, qty, section })
      setName('')
      setQty('')
    } catch (err) {
      toast.error(err)
    }
  }

  async function clear() {
    const removed = await clearBoughtGroceries().catch(toast.error)
    if (removed?.length) toast.success(`ล้าง ${removed.length} รายการแล้ว`, { label: 'เลิกทำ', onClick: () => void db.groceryItems.bulkPut(removed) })
  }

  return (
    <Panel title="รายการซื้อของ" count={`เหลือ ${open.length}`}>
      <form onSubmit={add} className="mb-3 space-y-2 rounded-2xl bg-surface-2 p-3">
        <div className="flex gap-2">
          <Input className="bg-surface" placeholder="ของที่ต้องซื้อ" value={name} onChange={(e) => setName(e.target.value)} />
          <Input className="!w-24 shrink-0 bg-surface" placeholder="จำนวน" value={qty} onChange={(e) => setQty(e.target.value)} aria-label="จำนวน" />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {SECTIONS.map((s) => (
            <button
              type="button"
              key={s}
              onClick={() => setSection(section === s ? '' : s)}
              className={cn('h-7 rounded-full px-3 text-xs', section === s ? 'bg-fg text-bg' : 'bg-surface text-fg-2 hover:bg-surface-3')}
            >
              {s}
            </button>
          ))}
          <Button type="submit" size="sm" variant="primary" className="ml-auto" disabled={!name.trim()}>
            เพิ่ม
          </Button>
        </div>
      </form>

      {open.length === 0 && <p className="py-4 text-center text-sm text-muted">ไม่มีของต้องซื้อ 🛒</p>}
      {sections.map((s) => (
        <div key={s} className="mt-3">
          <h3 className="mb-1 text-xs font-medium text-muted">{s}</h3>
          <ul>
            {open
              .filter((i) => (i.section || OTHER) === s)
              .map((i) => (
                <Row key={i.id} item={i} />
              ))}
          </ul>
        </div>
      ))}

      {bought.length > 0 && (
        <div className="mt-4 border-t border-border/70 pt-3">
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-xs font-medium text-muted">ซื้อแล้ว {bought.length}</h3>
            <button onClick={clear} className="rounded-full bg-surface-2 px-3 py-1 text-xs hover:bg-surface-3">
              ล้างรายการที่ซื้อแล้ว
            </button>
          </div>
          <ul>
            {bought.map((i) => (
              <Row key={i.id} item={i} />
            ))}
          </ul>
        </div>
      )}
    </Panel>
  )
}

function Row({ item }: { item: GroceryItem }) {
  const toast = useToast()
  return (
    <li className="group flex items-center gap-3 rounded-xl px-1 py-1.5 hover:bg-surface-2/60">
      <Tick done={item.done} onClick={() => updateGrocery(item.id, { done: !item.done }).catch(toast.error)} label={item.name} />
      <span className={cn('flex-1 text-sm', item.done && 'text-muted line-through')}>{item.name}</span>
      {item.qty && <span className="text-xs text-muted">{item.qty}</span>}
      <button onClick={() => deleteGrocery(item.id).catch(toast.error)} className="text-muted opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={`ลบ ${item.name}`}>
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </li>
  )
}

function MealGrid({ days, meals, today }: { days: LocalDate[]; meals: Meal[]; today: LocalDate }) {
  const get = (d: LocalDate, s: MealSlot) => meals.find((m) => m.date === d && m.slot === s)?.text ?? ''
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <div className="grid min-w-[560px] grid-cols-7 gap-1.5">
        {days.map((d) => (
          <div key={d} className={cn('rounded-2xl p-2', d === today ? 'bg-fg/[0.06] ring-1 ring-fg/20' : 'bg-surface-2')}>
            <div className="mb-2 text-center">
              <div className="text-[11px] text-muted">{formatDate(d, 'weekday')}</div>
              <div className="text-sm font-semibold tabular-nums">{Number(d.slice(8))}</div>
            </div>
            <div className="space-y-1.5">
              {MEAL_SLOTS.map((s) => (
                <MealCell key={`${d}-${s}-${get(d, s)}`} date={d} slot={s} initial={get(d, s)} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function MealCell({ date, slot, initial }: { date: LocalDate; slot: MealSlot; initial: string }) {
  const toast = useToast()
  const [text, setText] = useState(initial)
  return (
    <label className="block rounded-xl bg-surface p-1.5 shadow-card">
      <span className="block text-[10px] text-muted">{MEAL_LABEL[slot]}</span>
      <textarea
        rows={2}
        value={text}
        placeholder="—"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text.trim() !== initial && setMeal(date, slot, text).catch(toast.error)}
        className="w-full resize-none bg-transparent text-xs leading-snug placeholder:text-muted/50 focus:outline-none"
      />
    </label>
  )
}
