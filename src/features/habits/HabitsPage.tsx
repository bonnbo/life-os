import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Check, Flame, Minus, MoreHorizontal, Pencil, Plus, Repeat, Trash2 } from 'lucide-react'
import { db } from '@/db/db'
import type { Habit } from '@/domain/schemas'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, PageHeader, ProgressRing, StatTile } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/Modal'
import { Popover } from '@/components/ui/Popover'
import { useConfirm, useToast } from '@/components/feedback'
import { axisProps, ChartTooltip, useChartColors } from '@/components/charts'
import { dailyHabitRates, habitCompletion, habitCount, habitStreak, isHabitDone, isHabitScheduled, logIndex } from '@/lib/analytics'
import { addDays, addMonths, dayOfWeek, eachDay, endOfMonth, formatDate, formatMonth, relativeDay, startOfMonth, startOfWeek, weekdayShort } from '@/lib/date'
import { avg, cn, pct } from '@/lib/utils'
import { checkInHabit, deleteHabit, moveHabit, setHabitCount, updateHabit } from '@/services/habits'

export function scheduleLabel(h: Habit) {
  if (h.days.length === 7) return 'ทุกวัน'
  if (h.days.length === 5 && [1, 2, 3, 4, 5].every((d) => h.days.includes(d))) return 'จันทร์–ศุกร์'
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => h.days.includes(d)).map(weekdayShort).join(' ')
}

export function HabitsPage() {
  const { today } = useApp()
  const dialogs = useDialogs()
  const [params, setParams] = useSearchParams()
  const [date, setDate] = useState(today)
  const [showArchived, setShowArchived] = useState(false)
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), [])
  const logs = useLiveQuery(() => db.habitLogs.toArray(), [])
  const idx = useMemo(() => logIndex(logs ?? []), [logs])
  const active = useMemo(() => habits?.filter((h) => !h.archived) ?? [], [habits])
  const archived = useMemo(() => habits?.filter((h) => h.archived) ?? [], [habits])
  const detail = habits?.find((h) => h.id === params.get('id'))
  const c = useChartColors()

  const stats = useMemo(() => {
    if (!habits || !logs) return null
    const rates30 = dailyHabitRates(active, idx, addDays(today, -29), today)
    const r7 = avg(rates30.slice(-7).map((r) => r.rate).filter((x): x is number => x !== null))
    const r30 = avg(rates30.map((r) => r.rate).filter((x): x is number => x !== null))
    const todayR = rates30.at(-1)!
    const streaks = active.map((h) => ({ h, s: habitStreak(h, idx, today) }))
    const top = streaks.sort((a, b) => b.s.current - a.s.current)[0]
    return { rates30, r7, r30, todayR, top }
  }, [habits, logs, active, idx, today])

  const weekStrip = eachDay(addDays(today, -6), today)
  const loading = !habits || !logs

  return (
    <div>
      <PageHeader
        title="Habit Tracker"
        description="สร้างนิสัยดีทีละวัน — เช็กอิน ดู streak และสถิติ"
        actions={
          <Button variant="primary" onClick={() => dialogs.openHabit()}>
            <Plus className="h-4 w-4" /> นิสัยใหม่
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="วันนี้" value={stats ? `${stats.todayR.done}/${stats.todayR.scheduled}` : '–'} hint="นิสัยที่ทำแล้ว" />
        <StatTile label="ทำได้เฉลี่ย 7 วัน" value={stats?.r7 != null ? pct(stats.r7) : '–'} hint="Completion rate" />
        <StatTile label="ทำได้เฉลี่ย 30 วัน" value={stats?.r30 != null ? pct(stats.r30) : '–'} hint="Completion rate" />
        <StatTile
          label="Streak สูงสุดตอนนี้"
          value={
            <span className="inline-flex items-center gap-1">
              <Flame className="h-5 w-5 text-warning" />
              {stats?.top?.s.current ?? 0}
            </span>
          }
          hint={stats?.top ? stats.top.h.name : 'ยังไม่มีนิสัย'}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3">
            <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="เลือกวันที่เช็กอิน">
              {weekStrip.map((d) => (
                <button
                  key={d}
                  role="tab"
                  aria-selected={d === date}
                  onClick={() => setDate(d)}
                  className={cn('flex w-11 shrink-0 flex-col items-center rounded-lg py-1.5 text-xs transition-colors', d === date ? 'bg-accent text-accent-fg' : 'text-muted hover:bg-surface-2')}
                >
                  <span className="text-[10px]">{weekdayShort(dayOfWeek(d))}</span>
                  <span className="font-semibold">{Number(d.slice(8))}</span>
                </button>
              ))}
            </div>
            <span className="text-xs text-muted">เช็กอินของ: {relativeDay(date, today)}</span>
          </div>
          {loading ? (
            <CardSkeleton rows={4} />
          ) : active.length === 0 ? (
            <EmptyState
              icon={<Repeat className="h-6 w-6" />}
              title="ยังไม่มีนิสัยที่ติดตาม"
              description="เริ่มจากนิสัยเล็กๆ 1–3 อย่าง เช่น ดื่มน้ำ อ่านหนังสือ หรือออกกำลังกาย"
              action={
                <Button variant="primary" size="sm" onClick={() => dialogs.openHabit()}>
                  <Plus className="h-4 w-4" /> สร้างนิสัยแรก
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-border">
              {active.map((h, i) => (
                <HabitRow key={h.id} habit={h} idx={idx} date={date} first={i === 0} last={i === active.length - 1} onOpen={() => setParams({ id: h.id })} />
              ))}
            </ul>
          )}
          {archived.length > 0 && (
            <div className="border-t border-border p-3">
              <button className="text-xs text-muted hover:text-fg" onClick={() => setShowArchived((s) => !s)}>
                {showArchived ? 'ซ่อน' : 'แสดง'}นิสัยที่เก็บถาวร ({archived.length})
              </button>
              {showArchived && (
                <ul className="mt-2 divide-y divide-border">
                  {archived.map((h) => (
                    <ArchivedRow key={h.id} habit={h} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Completion รายวัน (30 วัน)" subtitle="สัดส่วนนิสัยที่ทำสำเร็จต่อวัน" />
          <div className="h-56 px-2 pb-4">
            {stats && active.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.rates30.map((r) => ({ ...r, value: r.rate === null ? null : Math.round(r.rate * 100) }))} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="date" {...axisProps(c)} tickFormatter={(d: string) => String(Number(d.slice(8)))} interval={4} />
                  <YAxis {...axisProps(c)} domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v: number) => `${v}%`} />
                  <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip labelFormatter={(l) => formatDate(String(l), 'long')} formatter={(v) => (v == null ? 'ไม่มีนิสัยที่ต้องทำ' : `${v}%`)} />} />
                  <Bar dataKey="value" name="ทำสำเร็จ" fill={c.s1} radius={[4, 4, 0, 0]} maxBarSize={14} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState compact title="ยังไม่มีข้อมูล" description="เช็กอินนิสัยเพื่อดูกราฟ" />
            )}
          </div>
        </Card>
      </div>

      {detail && <HabitDetail habit={detail} idx={idx} onClose={() => setParams({})} />}
    </div>
  )
}

/* ---------------- Row ---------------- */

function HabitRow({ habit: h, idx, date, first, last, onOpen }: { habit: Habit; idx: Map<string, number>; date: string; first: boolean; last: boolean; onOpen: () => void }) {
  const { today } = useApp()
  const toast = useToast()
  const confirm = useConfirm()
  const dialogs = useDialogs()
  const count = habitCount(idx, h.id, date)
  const done = count >= h.target
  const scheduled = isHabitScheduled(h, date)
  const streak = habitStreak(h, idx, today)
  const rate30 = habitCompletion(h, idx, addDays(today, -29), today)
  const last14 = eachDay(addDays(today, -13), today)

  const check = async () => {
    try {
      const next = await checkInHabit(h, date)
      if (next >= h.target && count < h.target) toast.success(`${h.icon} ${h.name} — สำเร็จ!`)
    } catch (e) {
      toast.error(e)
    }
  }
  const setCount = (n: number) => setHabitCount(h.id, date, n).catch(toast.error)

  const remove = async () => {
    if (!(await confirm({ title: 'ลบนิสัยนี้?', message: `“${h.name}” และประวัติการเช็กอินทั้งหมดจะถูกลบถาวร (ถ้าต้องการเก็บสถิติ ให้ใช้ "เก็บถาวร" แทน)`, confirmLabel: 'ลบถาวร', danger: true }))) return
    try {
      await deleteHabit(h.id)
      toast.success('ลบนิสัยแล้ว')
    } catch (e) {
      toast.error(e)
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
      {h.target <= 1 ? (
        <button
          onClick={check}
          aria-pressed={done}
          aria-label={done ? `ยกเลิกเช็กอิน ${h.name}` : `เช็กอิน ${h.name}`}
          className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-xl border-2 text-lg transition-all', done ? 'border-transparent text-white' : 'border-border hover:border-accent')}
          style={done ? { background: h.color } : undefined}
        >
          {done ? <Check className="h-5 w-5" strokeWidth={3} /> : h.icon}
        </button>
      ) : (
        <ProgressRing value={count / h.target} size={44} stroke={4} color={h.color}>
          <button onClick={check} className="text-[11px] font-semibold tabular-nums" aria-label={`เพิ่ม 1 ${h.unit || 'ครั้ง'} สำหรับ ${h.name}`}>
            {done ? <Check className="h-4 w-4" style={{ color: h.color }} strokeWidth={3} /> : `${count}/${h.target}`}
          </button>
        </ProgressRing>
      )}
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-fg">
            {h.target > 1 && <span className="mr-1">{h.icon}</span>}
            {h.name}
          </span>
          {h.isAvoid && <Badge tone="warning">ลด/เลี่ยง</Badge>}
          {!scheduled && <Badge>ไม่ได้กำหนดวันนี้</Badge>}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
          <span>{scheduleLabel(h)}</span>
          {h.target > 1 && (
            <span>
              เป้า {h.target} {h.unit || 'ครั้ง'}/วัน
            </span>
          )}
          <span className="inline-flex items-center gap-0.5">
            <Flame className={cn('h-3 w-3', streak.current > 0 && 'text-warning')} /> {streak.current} (ดีที่สุด {streak.best})
          </span>
          <span>30 วัน: {rate30.rate !== null ? pct(rate30.rate) : '–'}</span>
        </div>
      </button>
      <div className="hidden items-center gap-[3px] md:flex" aria-hidden>
        {last14.map((d) => {
          const sch = isHabitScheduled(h, d)
          const ok = isHabitDone(h, idx, d)
          return <span key={d} title={formatDate(d)} className={cn('h-4 w-2 rounded-sm', !sch ? 'bg-transparent ring-1 ring-border ring-inset' : ok ? '' : 'bg-surface-3')} style={ok ? { background: h.color } : undefined} />
        })}
      </div>
      <div className="flex items-center gap-0.5">
        {h.target > 1 && (
          <>
            <Button variant="ghost" size="icon-sm" onClick={() => setCount(count - 1)} disabled={count <= 0} aria-label="ลด 1">
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => setCount(count + 1)} aria-label="เพิ่ม 1">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </>
        )}
        <Popover
          trigger={({ toggle }) => (
            <Button variant="ghost" size="icon-sm" onClick={toggle} aria-label={`ตัวเลือกของ ${h.name}`}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          )}
          className="w-44 p-1"
        >
          {(close) => {
            const item = (label: string, Icon: typeof Pencil, fn: () => void, danger?: boolean, disabled?: boolean) => (
              <button
                disabled={disabled}
                onClick={() => {
                  close()
                  fn()
                }}
                className={cn('flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm disabled:opacity-40', danger ? 'text-danger hover:bg-danger-soft' : 'text-fg-2 hover:bg-surface-2')}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            )
            return (
              <div role="menu">
                {item('แก้ไข', Pencil, () => dialogs.openHabit(h))}
                {item('เลื่อนขึ้น', ArrowUp, () => moveHabit(h.id, -1).catch(toast.error), false, first)}
                {item('เลื่อนลง', ArrowDown, () => moveHabit(h.id, 1).catch(toast.error), false, last)}
                {item('เก็บถาวร', Archive, () => updateHabit(h.id, { archived: true }).then(() => toast.success('เก็บถาวรแล้ว'), toast.error))}
                {item('ลบ', Trash2, remove, true)}
              </div>
            )
          }}
        </Popover>
      </div>
    </li>
  )
}

function ArchivedRow({ habit: h }: { habit: Habit }) {
  const toast = useToast()
  const confirm = useConfirm()
  return (
    <li className="flex items-center gap-3 py-2 text-sm text-muted">
      <span>{h.icon}</span>
      <span className="flex-1 truncate">{h.name}</span>
      <Button variant="ghost" size="sm" onClick={() => updateHabit(h.id, { archived: false }).then(() => toast.success('นำกลับมาใช้แล้ว'), toast.error)}>
        <ArchiveRestore className="h-3.5 w-3.5" /> นำกลับ
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="ลบถาวร"
        onClick={async () => {
          if (await confirm({ title: 'ลบนิสัยถาวร?', message: `“${h.name}” และประวัติทั้งหมดจะถูกลบ`, confirmLabel: 'ลบ', danger: true })) deleteHabit(h.id).catch(toast.error)
        }}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </li>
  )
}

/* ---------------- Detail: heatmap + weekly/monthly ---------------- */

function HabitDetail({ habit: h, idx, onClose }: { habit: Habit; idx: Map<string, number>; onClose: () => void }) {
  const { today, settings } = useApp()
  const dialogs = useDialogs()
  const toast = useToast()
  const c = useChartColors()
  const weeks = 26
  const gridStart = addDays(startOfWeek(today, settings.weekStartsOn), -7 * (weeks - 1))
  const days = eachDay(gridStart, today)
  const streak = habitStreak(h, idx, today)
  const all = habitCompletion(h, idx, h.startDate, today)

  const weekly = Array.from({ length: 8 }, (_, i) => {
    const ws = addDays(startOfWeek(today, settings.weekStartsOn), -7 * (7 - i))
    const r = habitCompletion(h, idx, ws, addDays(ws, 6) > today ? today : addDays(ws, 6))
    return { label: formatDate(ws, 'short'), value: r.rate === null ? null : Math.round(r.rate * 100), done: r.done, total: r.total }
  })
  const monthly = Array.from({ length: 6 }, (_, i) => {
    const ms = addMonths(startOfMonth(today), -(5 - i))
    const me = endOfMonth(ms) > today ? today : endOfMonth(ms)
    const r = habitCompletion(h, idx, ms, me)
    return { label: formatMonth(ms), value: r.rate === null ? null : Math.round(r.rate * 100), done: r.done, total: r.total }
  })

  const cols: string[][] = []
  for (let i = 0; i < days.length; i += 7) cols.push(days.slice(i, i + 7))

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`${h.icon} ${h.name}`}
      description={`${scheduleLabel(h)} · เริ่ม ${formatDate(h.startDate)}${h.description ? ' · ' + h.description : ''}`}
      footer={
        <Button
          onClick={() => {
            onClose()
            dialogs.openHabit(h)
          }}
        >
          <Pencil className="h-3.5 w-3.5" /> แก้ไขนิสัย
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Streak ปัจจุบัน" value={`🔥 ${streak.current}`} />
        <StatTile label="Streak ดีที่สุด" value={streak.best} />
        <StatTile label="Completion ทั้งหมด" value={all.rate !== null ? pct(all.rate) : '–'} hint={`${all.done}/${all.total} วันที่กำหนด`} />
        <StatTile label="เช็กอินรวม" value={all.done} hint="วัน" />
      </div>

      <h4 className="mt-6 mb-2 text-sm font-semibold">Calendar Heatmap (26 สัปดาห์)</h4>
      <p className="mb-2 text-xs text-muted">คลิกช่องเพื่อเช็กอิน / ยกเลิกย้อนหลัง</p>
      <div className="overflow-x-auto pb-2">
        <div className="flex gap-[3px]">
          {cols.map((col, i) => (
            <div key={i} className="flex flex-col gap-[3px]">
              {col.map((d) => {
                const cnt = habitCount(idx, h.id, d)
                const ratio = Math.min(1, cnt / h.target)
                const sch = isHabitScheduled(h, d)
                return (
                  <button
                    key={d}
                    title={`${formatDate(d, 'long')}: ${cnt}/${h.target}${sch ? '' : ' (ไม่ได้กำหนด)'}`}
                    aria-label={`${formatDate(d)} ${cnt >= h.target ? 'สำเร็จ' : 'ยังไม่สำเร็จ'}`}
                    disabled={d < h.startDate}
                    onClick={() => setHabitCount(h.id, d, cnt >= h.target ? 0 : h.target).catch(toast.error)}
                    className={cn('h-3.5 w-3.5 rounded-[3px] disabled:opacity-30', ratio === 0 && (sch ? 'bg-surface-3' : 'bg-surface-2'), d === today && 'ring-1 ring-fg')}
                    style={ratio > 0 ? { background: h.color, opacity: 0.35 + ratio * 0.65 } : undefined}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex items-center gap-2 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-[3px] bg-surface-3" /> ไม่ได้ทำ
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-[3px] bg-surface-2" /> ไม่ได้กำหนด
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-[3px]" style={{ background: h.color }} /> สำเร็จ
        </span>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {[
          { title: 'รายสัปดาห์ (8 สัปดาห์)', data: weekly },
          { title: 'รายเดือน (6 เดือน)', data: monthly },
        ].map((chart) => (
          <div key={chart.title}>
            <h4 className="mb-2 text-sm font-semibold">{chart.title}</h4>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart.data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="label" {...axisProps(c)} interval={0} tick={{ fill: c.muted, fontSize: 10 }} />
                  <YAxis {...axisProps(c)} domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v: number) => `${v}%`} />
                  <Tooltip
                    cursor={{ fill: c.grid, opacity: 0.5 }}
                    content={<ChartTooltip formatter={(v) => (v == null ? '–' : `${v}%`)} />}
                  />
                  <Bar dataKey="value" name="Completion" fill={h.color} radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  )
}
