import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarDays, ChevronLeft, ChevronRight, ListTodo, Plus, Search, Sparkles, Wand2 } from 'lucide-react'
import { db } from '@/db/db'
import type { Task } from '@/domain/schemas'
import { PRIORITIES, TASK_STATUSES } from '@/domain/schemas'
import { PRIORITY_LABEL, STATUS_LABEL } from '@/domain/labels'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { Badge, Button, Card, CardSkeleton, EmptyState, PageHeader, ProgressBar, Segmented, StatTile } from '@/components/ui/primitives'
import { Input, Select } from '@/components/ui/form'
import { useToast } from '@/components/feedback'
import { TaskCheckbox, TaskItem, useTaskActions } from './TaskItem'
import { RecurringView } from './RecurringView'
import { isOverdue, sortTasks, taskCompletion } from '@/lib/analytics'
import {
  addDays,
  addMonths,
  dayOfWeek,
  eachDay,
  endOfMonth,
  endOfWeek,
  formatDate,
  formatMonth,
  nowTime,
  relativeDay,
  startOfMonth,
  startOfWeek,
  timeToMinutes,
  weekdayShort,
} from '@/lib/date'
import { cn, norm, pct } from '@/lib/utils'
import { buildLifeContext, getProvider, loadLifeData, type PrioritizedTask, type ScheduleSuggestion } from '@/ai'
import { scoreTask } from '@/ai/providers/ruleBased'
import { updateTask } from '@/services/tasks'

type View = 'list' | 'day' | 'week' | 'month' | 'recurring'
type StatusFilter = 'open' | 'all' | 'overdue' | Task['status']

export function PlannerPage() {
  const [params, setParams] = useSearchParams()
  const { today } = useApp()
  const dialogs = useDialogs()
  const view = (params.get('view') as View) || 'list'
  const [cursor, setCursor] = useState(params.get('date') || today)
  const tasks = useLiveQuery(() => db.tasks.toArray(), [])
  const goals = useLiveQuery(() => db.goals.toArray(), [])
  const goalTitle = useMemo(() => new Map(goals?.map((g) => [g.id, g.title])), [goals])

  // PWA shortcut: #/planner?new=task
  useEffect(() => {
    if (params.get('new') !== 'task') return
    dialogs.openTask({ date: today })
    const p = new URLSearchParams(params)
    p.delete('new')
    setParams(p, { replace: true })
  }, [params, setParams, dialogs, today])

  const setView = (v: View) => {
    const p = new URLSearchParams(params)
    p.set('view', v)
    setParams(p, { replace: true })
  }
  const openDay = (d: string) => {
    setCursor(d)
    setView('day')
  }

  const stats = useMemo(() => {
    if (!tasks) return null
    const ws = startOfWeek(today)
    return {
      today: taskCompletion(tasks, today, today),
      week: taskCompletion(tasks, ws, endOfWeek(today)),
      month: taskCompletion(tasks, startOfMonth(today), endOfMonth(today)),
      overdue: tasks.filter((t) => isOverdue(t, today)).length,
      inProgress: tasks.filter((t) => t.status === 'in_progress').length,
    }
  }, [tasks, today])

  return (
    <div>
      <PageHeader
        title="Tasks & Planner"
        description="วางแผนงานและกิจกรรมรายวัน รายสัปดาห์"
        actions={
          <>
            <Segmented
              value={view}
              onChange={setView}
              size="sm"
              options={[
                { value: 'list', label: 'รายการ' },
                { value: 'day', label: 'วัน' },
                { value: 'week', label: 'สัปดาห์' },
                { value: 'month', label: 'เดือน' },
                { value: 'recurring', label: 'งานประจำ' },
              ]}
            />
            <Button variant="primary" onClick={() => (view === 'recurring' ? dialogs.openRecurrence() : dialogs.openTask({ date: view === 'list' ? today : cursor }))}>
              <Plus className="h-4 w-4" /> เพิ่มงาน
            </Button>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="วันนี้"
          value={stats ? `${stats.today.done}/${stats.today.total}` : '–'}
          hint={stats?.today.rate != null ? <ProgressBar value={stats.today.rate} className="mt-2" label="ความคืบหน้าวันนี้" /> : 'ยังไม่มีงานวันนี้'}
        />
        <StatTile label="Completion Rate สัปดาห์นี้" value={stats?.week.rate != null ? pct(stats.week.rate) : '–'} hint={stats ? `${stats.week.done} จาก ${stats.week.total} งาน` : ''} />
        <StatTile label="เดือนนี้" value={stats?.month.rate != null ? pct(stats.month.rate) : '–'} hint={stats ? `${stats.month.done} จาก ${stats.month.total} งาน` : ''} />
        <StatTile
          label="เลยกำหนด / กำลังทำ"
          value={
            <span>
              <span className={cn(stats?.overdue ? 'text-danger' : '')}>{stats?.overdue ?? 0}</span>
              <span className="text-muted"> / </span>
              <span className="text-info">{stats?.inProgress ?? 0}</span>
            </span>
          }
          hint="งานที่ต้องจัดการ"
        />
      </div>

      {!tasks ? (
        <Card>
          <CardSkeleton rows={5} />
        </Card>
      ) : view === 'list' ? (
        <ListView tasks={tasks} goalTitle={goalTitle} />
      ) : view === 'day' ? (
        <DayView tasks={tasks} date={cursor} setDate={setCursor} goalTitle={goalTitle} />
      ) : view === 'recurring' ? (
        <RecurringView />
      ) : view === 'week' ? (
        <WeekView tasks={tasks} cursor={cursor} setCursor={setCursor} openDay={openDay} />
      ) : (
        <MonthView tasks={tasks} cursor={cursor} setCursor={setCursor} openDay={openDay} />
      )}
    </div>
  )
}

/* ============================ List ============================ */

function ListView({ tasks, goalTitle }: { tasks: Task[]; goalTitle: Map<string, string> }) {
  const [params, setParams] = useSearchParams()
  const { today, settings } = useApp()
  const dialogs = useDialogs()
  const status = (params.get('filter') as StatusFilter) || 'open'
  const sort = params.get('sort') === 'smart' ? 'smart' : 'date'
  const [priority, setPriority] = useState<string>('')
  const [category, setCategory] = useState<string>('')
  const [q, setQ] = useState('')

  const setParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    setParams(p, { replace: true })
  }

  const categories = useMemo(
    () => Array.from(new Set([...settings.taskCategories, ...tasks.map((t) => t.category).filter(Boolean)])),
    [tasks, settings.taskCategories],
  )

  const filtered = useMemo(() => {
    const term = norm(q)
    return tasks.filter((t) => {
      if (status === 'open' && t.status === 'completed') return false
      if (status === 'overdue' && !isOverdue(t, today)) return false
      if ((TASK_STATUSES as readonly string[]).includes(status) && t.status !== status) return false
      if (priority && t.priority !== priority) return false
      if (category && t.category !== category) return false
      if (term && !norm(`${t.title} ${t.notes} ${t.category}`).includes(term)) return false
      return true
    })
  }, [tasks, status, priority, category, q, today])

  const scored = useMemo(() => {
    if (sort !== 'smart') return null
    const m = new Map<string, PrioritizedTask>()
    for (const t of filtered) {
      if (t.status === 'completed') continue
      m.set(t.id, scoreTask({ ...t, goalLinked: !!t.goalId }, today))
    }
    return m
  }, [filtered, sort, today])

  const groups = useMemo(() => {
    if (scored) {
      const open = filtered.filter((t) => t.status !== 'completed').sort((a, b) => scored.get(b.id)!.score - scored.get(a.id)!.score)
      const done = sortTasks(filtered.filter((t) => t.status === 'completed'))
      return [
        { key: 'smart', title: 'จัดลำดับตามความสำคัญและความเร่งด่วน', items: open },
        { key: 'done', title: 'เสร็จแล้ว', items: done },
      ]
    }
    const sorted = sortTasks(filtered)
    const g = {
      overdue: [] as Task[],
      today: [] as Task[],
      upcoming: [] as Task[],
      nodate: [] as Task[],
      past: [] as Task[],
      done: [] as Task[],
    }
    for (const t of sorted) {
      if (t.status === 'completed') g.done.push(t)
      else if (!t.date) g.nodate.push(t)
      else if (t.date < today) g.overdue.push(t)
      else if (t.date === today) g.today.push(t)
      else g.upcoming.push(t)
    }
    g.done.sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
    return [
      { key: 'overdue', title: 'เลยกำหนด', items: g.overdue },
      { key: 'today', title: 'วันนี้', items: g.today },
      { key: 'upcoming', title: 'กำลังจะมาถึง', items: g.upcoming },
      { key: 'nodate', title: 'ไม่ระบุวัน', items: g.nodate },
      { key: 'done', title: 'เสร็จแล้ว', items: g.done },
    ]
  }, [filtered, scored, today])

  const hasFilters = status !== 'open' || priority || category || q

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหางาน…" className="pl-8" aria-label="ค้นหางาน" />
        </div>
        <Select value={status} onChange={(e) => setParam('filter', e.target.value === 'open' ? null : e.target.value)} className="w-auto" aria-label="กรองสถานะ">
          <option value="open">ยังไม่เสร็จ</option>
          <option value="all">ทั้งหมด</option>
          <option value="overdue">เลยกำหนด</option>
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
        <Select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-auto" aria-label="กรองความสำคัญ">
          <option value="">ทุกความสำคัญ</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </Select>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto" aria-label="กรองหมวดหมู่">
          <option value="">ทุกหมวด</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <Button variant={sort === 'smart' ? 'primary' : 'outline'} size="md" onClick={() => setParam('sort', sort === 'smart' ? null : 'smart')} title="ใช้ AI-ready engine จัดลำดับงาน">
          <Sparkles className="h-4 w-4" /> จัดลำดับอัจฉริยะ
        </Button>
      </div>
      <div className="p-2">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<ListTodo className="h-6 w-6" />}
            title={hasFilters ? 'ไม่พบงานตามตัวกรอง' : 'ยังไม่มีงาน'}
            description={hasFilters ? 'ลองเปลี่ยนตัวกรองหรือคำค้นหา' : 'เริ่มจากเพิ่มงานแรกของคุณ แล้วจัดการได้ทุกมุมมอง'}
            action={
              hasFilters ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setPriority('')
                    setCategory('')
                    setQ('')
                    setParam('filter', null)
                  }}
                >
                  ล้างตัวกรอง
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={() => dialogs.openTask()}>
                  <Plus className="h-4 w-4" /> เพิ่มงาน
                </Button>
              )
            }
          />
        ) : (
          groups
            .filter((g) => g.items.length)
            .map((g) => (
              <section key={g.key} className="mb-2">
                <h3 className={cn('flex items-center gap-2 px-3 pt-3 pb-1 text-xs font-semibold', g.key === 'overdue' ? 'text-danger' : 'text-muted')}>
                  {g.title}
                  <span className="font-normal tabular-nums">{g.items.length}</span>
                </h3>
                {g.items.map((t) => (
                  <div key={t.id} className="relative">
                    <TaskItem task={t} goalTitle={t.goalId ? goalTitle.get(t.goalId) : undefined} />
                    {scored?.get(t.id) && (
                      <div className="-mt-1 mb-1 flex flex-wrap gap-1 pl-11">
                        {scored.get(t.id)!.reasons.map((r) => (
                          <span key={r} className="text-[10px] text-muted">
                            • {r}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </section>
            ))
        )}
      </div>
    </Card>
  )
}

/* ============================ Day ============================ */

const HOUR_PX = 56
const DAY_START = 6
const DAY_END = 23

function DateNav({ label, onPrev, onNext, onToday }: { label: string; onPrev: () => void; onNext: () => void; onToday: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon-sm" onClick={onPrev} aria-label="ก่อนหน้า">
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="icon-sm" onClick={onNext} aria-label="ถัดไป">
        <ChevronRight className="h-4 w-4" />
      </Button>
      <span className="mx-2 text-sm font-semibold text-fg">{label}</span>
      <Button variant="outline" size="sm" onClick={onToday}>
        วันนี้
      </Button>
    </div>
  )
}

function DayView({ tasks, date, setDate, goalTitle }: { tasks: Task[]; date: string; setDate: (d: string) => void; goalTitle: Map<string, string> }) {
  const { today } = useApp()
  const dialogs = useDialogs()
  const toast = useToast()
  const a = useTaskActions()
  const [suggestions, setSuggestions] = useState<ScheduleSuggestion[] | null>(null)
  const dayTasks = tasks.filter((t) => t.date === date)
  const timed = dayTasks.filter((t) => t.startTime).sort((x, y) => x.startTime!.localeCompare(y.startTime!))
  const untimed = sortTasks(dayTasks.filter((t) => !t.startTime))
  const stat = taskCompletion(tasks, date, date)

  async function suggest() {
    try {
      const ctx = buildLifeContext(await loadLifeData(), { ref: date })
      const s = await getProvider().suggestSchedule(ctx)
      setSuggestions(s)
      if (!s.length) toast.info('ไม่มีงานที่ยังไม่ได้กำหนดเวลา หรือไม่มีช่วงว่างเหลือในวันนี้')
    } catch (e) {
      toast.error(e)
    }
  }
  async function applySuggestions() {
    if (!suggestions) return
    try {
      for (const s of suggestions) await updateTask(s.taskId, { startTime: s.startTime, endTime: s.endTime })
      toast.success(`จัดตารางให้ ${suggestions.length} งานแล้ว`)
      setSuggestions(null)
    } catch (e) {
      toast.error(e)
    }
  }

  // layout overlapping events into columns
  const layout = useMemo(() => {
    const items = timed.map((t) => {
      const s = timeToMinutes(t.startTime!)
      const e = t.endTime ? timeToMinutes(t.endTime) : s + 30
      return { t, s, e, col: 0, cols: 1 }
    })
    const active: typeof items = []
    let cluster: typeof items = []
    const flush = () => {
      const n = Math.max(1, ...cluster.map((c) => c.col + 1))
      cluster.forEach((c) => (c.cols = n))
      cluster = []
    }
    for (const it of items) {
      for (let i = active.length - 1; i >= 0; i--) if (active[i].e <= it.s) active.splice(i, 1)
      if (!active.length) flush()
      const used = new Set(active.map((x) => x.col))
      let col = 0
      while (used.has(col)) col++
      it.col = col
      active.push(it)
      cluster.push(it)
    }
    flush()
    return items
  }, [timed])

  const hours = Array.from({ length: DAY_END - DAY_START + 1 }, (_, i) => DAY_START + i)

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
          <DateNav label={`${relativeDay(date, today)} · ${formatDate(date, 'long')}`} onPrev={() => setDate(addDays(date, -1))} onNext={() => setDate(addDays(date, 1))} onToday={() => setDate(today)} />
          <span className="text-xs text-muted">{stat.total ? `เสร็จ ${stat.done}/${stat.total}` : 'ไม่มีงาน'}</span>
        </div>
        <div className="relative max-h-[640px] overflow-y-auto">
          <div className="relative" style={{ height: hours.length * HOUR_PX }}>
            {hours.map((h, i) => (
              <button
                key={h}
                type="button"
                onClick={() => dialogs.openTask({ date, startTime: `${String(h).padStart(2, '0')}:00`, endTime: h < 23 ? `${String(h + 1).padStart(2, '0')}:00` : null })}
                className="group absolute inset-x-0 flex border-t border-border text-left hover:bg-surface-2/50"
                style={{ top: i * HOUR_PX, height: HOUR_PX }}
                aria-label={`เพิ่มงานเวลา ${h}:00`}
              >
                <span className="w-14 shrink-0 pt-1 pr-2 text-right text-[11px] text-muted tabular-nums">{String(h).padStart(2, '0')}:00</span>
                <span className="hidden pt-1 text-[11px] text-muted group-hover:inline">+ เพิ่มงาน</span>
              </button>
            ))}
            {date === today && <NowLine />}
            {layout.map(({ t, s, e, col, cols }) => {
              const top = ((Math.max(s, DAY_START * 60) - DAY_START * 60) / 60) * HOUR_PX
              const height = Math.max(24, ((Math.min(e, (DAY_END + 1) * 60) - Math.max(s, DAY_START * 60)) / 60) * HOUR_PX - 2)
              const done = t.status === 'completed'
              return (
                <div
                  key={t.id}
                  className={cn(
                    'absolute overflow-hidden rounded-lg border-l-[3px] px-2 py-1 text-xs shadow-card',
                    done ? 'border-success bg-success-soft text-muted' : t.priority === 'high' ? 'border-danger bg-surface-2' : t.priority === 'medium' ? 'border-warning bg-surface-2' : 'border-border-strong bg-surface-2',
                  )}
                  style={{ top: top + 1, height, left: `calc(3.5rem + (100% - 4rem) * ${col / cols})`, width: `calc((100% - 4rem) / ${cols} - 4px)` }}
                >
                  <div className="flex items-start gap-1.5">
                    <TaskCheckbox task={t} onToggle={() => a.toggle(t)} />
                    <button className="min-w-0 flex-1 text-left" onClick={() => a.edit(t)}>
                      <div className={cn('truncate font-medium', done ? 'line-through' : 'text-fg')}>{t.title}</div>
                      <div className="text-[10px] text-muted">
                        {t.startTime}
                        {t.endTime && `–${t.endTime}`}
                      </div>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </Card>

      <div className="grid content-start gap-4">
        <Card>
          <div className="flex items-center justify-between px-4 pt-4 pb-2">
            <h3 className="text-sm font-semibold">ยังไม่กำหนดเวลา</h3>
            <Button variant="ghost" size="sm" onClick={() => dialogs.openTask({ date })}>
              <Plus className="h-3.5 w-3.5" /> เพิ่ม
            </Button>
          </div>
          <div className="px-1 pb-2">
            {untimed.length ? (
              untimed.map((t) => <TaskItem key={t.id} task={t} showDate={false} compact goalTitle={t.goalId ? goalTitle.get(t.goalId) : undefined} />)
            ) : (
              <p className="px-3 pb-3 text-xs text-muted">ไม่มีงานที่ยังไม่ได้กำหนดเวลา</p>
            )}
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-accent" />
            <h3 className="text-sm font-semibold">แนะนำการจัดตารางเวลา</h3>
          </div>
          <p className="mt-1 text-xs text-muted">หาช่วงว่างระหว่าง 08:00–20:00 ให้งานที่ยังไม่กำหนดเวลา เรียงตามความสำคัญ</p>
          {suggestions && suggestions.length > 0 ? (
            <div className="mt-3 grid gap-1.5">
              {suggestions.map((s) => (
                <div key={s.taskId} className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs">
                  <span className="truncate text-fg">{s.title}</span>
                  <Badge tone="accent">
                    {s.startTime}–{s.endTime}
                  </Badge>
                </div>
              ))}
              <div className="mt-1 flex gap-2">
                <Button variant="primary" size="sm" onClick={applySuggestions}>
                  ใช้ตารางนี้
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSuggestions(null)}>
                  ยกเลิก
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" size="sm" className="mt-3" onClick={suggest} disabled={date < today}>
              <Sparkles className="h-3.5 w-3.5" /> แนะนำช่วงเวลา
            </Button>
          )}
        </Card>
      </div>
    </div>
  )
}

function NowLine() {
  useApp() // re-render each minute via context
  const m = timeToMinutes(nowTime())
  if (m < DAY_START * 60 || m > (DAY_END + 1) * 60) return null
  return (
    <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: ((m - DAY_START * 60) / 60) * HOUR_PX }}>
      <span className="ml-12 h-2 w-2 rounded-full bg-danger" />
      <span className="h-px flex-1 bg-danger" />
    </div>
  )
}

/* ============================ Week ============================ */

function WeekView({ tasks, cursor, setCursor, openDay }: { tasks: Task[]; cursor: string; setCursor: (d: string) => void; openDay: (d: string) => void }) {
  const { today, settings } = useApp()
  const dialogs = useDialogs()
  const a = useTaskActions()
  const ws = startOfWeek(cursor, settings.weekStartsOn)
  const days = eachDay(ws, addDays(ws, 6))
  const wk = taskCompletion(tasks, ws, addDays(ws, 6))
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
        <DateNav label={`${formatDate(ws, 'short')} – ${formatDate(addDays(ws, 6), 'medium')}`} onPrev={() => setCursor(addDays(ws, -7))} onNext={() => setCursor(addDays(ws, 7))} onToday={() => setCursor(today)} />
        <span className="text-xs text-muted">{wk.total ? `สำเร็จ ${pct(wk.rate ?? 0)} (${wk.done}/${wk.total})` : 'ยังไม่มีงานในสัปดาห์นี้'}</span>
      </div>
      <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-7 sm:divide-x sm:divide-y-0">
        {days.map((d) => {
          const list = sortTasks(tasks.filter((t) => t.date === d))
          return (
            <div key={d} className={cn('flex min-h-[120px] flex-col sm:min-h-[420px]', d === today && 'bg-accent-soft/30')}>
              <div className="flex items-center justify-between px-2.5 py-2">
                <button onClick={() => openDay(d)} className="text-left hover:text-accent">
                  <span className="text-[11px] text-muted">{weekdayShort(dayOfWeek(d))}</span>{' '}
                  <span className={cn('text-sm font-semibold', d === today ? 'text-accent' : 'text-fg')}>{Number(d.slice(8))}</span>
                </button>
                <Button variant="ghost" size="icon-sm" onClick={() => dialogs.openTask({ date: d })} aria-label={`เพิ่มงานวันที่ ${formatDate(d)}`}>
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="grid gap-1 px-1.5 pb-2">
                {list.map((t) => (
                  <div key={t.id} className="flex items-start gap-1.5 rounded-md bg-surface-2 px-1.5 py-1.5 text-xs">
                    <TaskCheckbox task={t} onToggle={() => a.toggle(t)} />
                    <button onClick={() => a.edit(t)} className="min-w-0 flex-1 text-left">
                      <span className={cn('line-clamp-2 break-words', t.status === 'completed' ? 'text-muted line-through' : 'text-fg')}>{t.title}</span>
                      {t.startTime && <span className="text-[10px] text-muted">{t.startTime}</span>}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

/* ============================ Month ============================ */

function MonthView({ tasks, cursor, setCursor, openDay }: { tasks: Task[]; cursor: string; setCursor: (d: string) => void; openDay: (d: string) => void }) {
  const { today, settings } = useApp()
  const ms = startOfMonth(cursor)
  const gridStart = startOfWeek(ms, settings.weekStartsOn)
  const gridEnd = endOfWeek(endOfMonth(ms), settings.weekStartsOn)
  const days = eachDay(gridStart, gridEnd)
  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>()
    for (const t of tasks) if (t.date) (m.get(t.date) ?? m.set(t.date, []).get(t.date)!).push(t)
    return m
  }, [tasks])
  const headers = Array.from({ length: 7 }, (_, i) => (settings.weekStartsOn + i) % 7)
  const mc = taskCompletion(tasks, ms, endOfMonth(ms))

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
        <DateNav label={formatMonth(ms)} onPrev={() => setCursor(addMonths(ms, -1))} onNext={() => setCursor(addMonths(ms, 1))} onToday={() => setCursor(today)} />
        <span className="text-xs text-muted">{mc.total ? `สำเร็จ ${pct(mc.rate ?? 0)} (${mc.done}/${mc.total})` : 'ยังไม่มีงานในเดือนนี้'}</span>
      </div>
      <div className="grid grid-cols-7 border-b border-border text-center text-[11px] text-muted">
        {headers.map((d) => (
          <div key={d} className="py-2">
            {weekdayShort(d)}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const list = byDay.get(d) ?? []
          const done = list.filter((t) => t.status === 'completed').length
          const inMonth = d.slice(0, 7) === ms.slice(0, 7)
          return (
            <button
              key={d}
              onClick={() => openDay(d)}
              className={cn('min-h-[72px] border-r border-b border-border p-1.5 text-left transition-colors hover:bg-surface-2 sm:min-h-[96px]', !inMonth && 'opacity-40')}
              aria-label={`${formatDate(d, 'long')} มี ${list.length} งาน`}
            >
              <span className={cn('inline-grid h-6 w-6 place-items-center rounded-full text-xs', d === today ? 'bg-accent font-semibold text-accent-fg' : 'text-fg-2')}>
                {Number(d.slice(8))}
              </span>
              <div className="mt-1 hidden gap-0.5 sm:grid">
                {sortTasks(list)
                  .slice(0, 3)
                  .map((t) => (
                    <span key={t.id} className={cn('truncate rounded px-1 text-[10px]', t.status === 'completed' ? 'text-muted line-through' : isOverdue(t, today) ? 'bg-danger-soft text-danger' : 'bg-surface-3 text-fg-2')}>
                      {t.title}
                    </span>
                  ))}
                {list.length > 3 && <span className="px-1 text-[10px] text-muted">+{list.length - 3} งาน</span>}
              </div>
              {list.length > 0 && (
                <span className="mt-1 flex items-center gap-1 text-[10px] text-muted sm:hidden">
                  <CalendarDays className="h-3 w-3" />
                  {done}/{list.length}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </Card>
  )
}
