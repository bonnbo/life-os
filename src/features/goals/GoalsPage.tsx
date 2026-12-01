import { useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, CalendarClock, Check, CheckCircle2, Pause, Pencil, Play, Plus, Target, Trash2, TrendingUp } from 'lucide-react'
import { db } from '@/db/db'
import { GOAL_HORIZONS, type Goal, type GoalHorizon, type Milestone } from '@/domain/schemas'
import { GOAL_HEALTH_LABEL, GOAL_STATUS_LABEL, HORIZON_LABEL } from '@/domain/labels'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, PageHeader, ProgressBar, ProgressRing, Segmented, StatTile } from '@/components/ui/primitives'
import { Field, Input, numOrNull } from '@/components/ui/form'
import { Modal } from '@/components/ui/Modal'
import { useConfirm, useToast } from '@/components/feedback'
import { TaskItem } from '@/features/tasks/TaskItem'
import { goalPace, type GoalHealth, type GoalPace } from '@/lib/analytics'
import { formatDate, relativeDay } from '@/lib/date'
import { avg, cn, pct } from '@/lib/utils'
import { addMilestone, deleteGoal, deleteGoalLog, deleteMilestone, logGoalProgress, toggleMilestone, updateGoal, updateMilestone } from '@/services/goals'
import { ValidationError } from '@/services/core'

export const HEALTH_TONE: Record<GoalHealth, 'success' | 'info' | 'warning' | 'danger' | 'neutral'> = {
  completed: 'success',
  on_track: 'success',
  at_risk: 'warning',
  behind: 'danger',
  overdue: 'danger',
  no_deadline: 'neutral',
  inactive: 'neutral',
}
const BAR_TONE = { success: 'success', info: 'accent', warning: 'warning', danger: 'danger', neutral: 'accent' } as const

type Tab = 'active' | GoalHorizon | 'done'

export function GoalsPage() {
  const { today } = useApp()
  const dialogs = useDialogs()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>('active')
  const goals = useLiveQuery(() => db.goals.toArray(), [])
  const milestones = useLiveQuery(() => db.milestones.toArray(), [])

  const paced = useMemo(() => {
    if (!goals || !milestones) return null
    return goals
      .map((g) => ({ g, p: goalPace(g, milestones, today), ms: milestones.filter((m) => m.goalId === g.id) }))
      .sort((a, b) => (a.g.deadline ?? '9999').localeCompare(b.g.deadline ?? '9999'))
  }, [goals, milestones, today])

  const list = useMemo(() => {
    if (!paced) return []
    if (tab === 'done') return paced.filter((x) => x.g.status !== 'active')
    if (tab === 'active') return paced.filter((x) => x.g.status === 'active')
    return paced.filter((x) => x.g.status === 'active' && x.g.horizon === tab)
  }, [paced, tab])

  const active = paced?.filter((x) => x.g.status === 'active') ?? []
  const late = active.filter((x) => ['behind', 'overdue', 'at_risk'].includes(x.p.health))
  const detail = paced?.find((x) => x.g.id === params.get('id'))

  return (
    <div>
      <PageHeader
        title="Life Goals"
        description="ตั้งเป้าหมาย แบ่งเป็น milestones และติดตามความคืบหน้า"
        actions={
          <Button variant="primary" onClick={() => dialogs.openGoal({ horizon: tab === 'short' || tab === 'mid' || tab === 'long' ? tab : 'short' })}>
            <Plus className="h-4 w-4" /> เป้าหมายใหม่
          </Button>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="กำลังดำเนินการ" value={active.length} hint="เป้าหมาย" />
        <StatTile label="ความคืบหน้าเฉลี่ย" value={active.length ? pct(avg(active.map((x) => x.p.progress)) ?? 0) : '–'} />
        <StatTile label="ต้องเร่ง / ล่าช้า" value={<span className={late.length ? 'text-warning' : ''}>{late.length}</span>} hint="เทียบกับเวลาที่ผ่านไป" />
        <StatTile label="สำเร็จแล้ว" value={paced?.filter((x) => x.g.status === 'completed').length ?? 0} hint="เป้าหมาย" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div>
          <Segmented
            value={tab}
            onChange={setTab}
            className="mb-4 max-w-full overflow-x-auto"
            options={[
              { value: 'active', label: 'ทั้งหมด', count: active.length },
              ...GOAL_HORIZONS.map((h) => ({ value: h as Tab, label: HORIZON_LABEL[h], count: active.filter((x) => x.g.horizon === h).length })),
              { value: 'done', label: 'ปิดแล้ว', count: (paced?.length ?? 0) - active.length },
            ]}
          />
          {!paced ? (
            <Card>
              <CardSkeleton />
            </Card>
          ) : list.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Target className="h-6 w-6" />}
                title={tab === 'done' ? 'ยังไม่มีเป้าหมายที่ปิดแล้ว' : 'ยังไม่มีเป้าหมายในหมวดนี้'}
                description="เป้าหมายที่ดีควรวัดผลได้และมี deadline เช่น “เก็บเงิน 50,000 บาท ภายใน มี.ค.”"
                action={
                  tab !== 'done' && (
                    <Button variant="primary" size="sm" onClick={() => dialogs.openGoal()}>
                      <Plus className="h-4 w-4" /> ตั้งเป้าหมาย
                    </Button>
                  )
                }
              />
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {list.map(({ g, p, ms }) => (
                <GoalCard key={g.id} goal={g} pace={p} milestones={ms} onOpen={() => setParams({ id: g.id })} />
              ))}
            </div>
          )}
        </div>

        <Card className="self-start">
          <CardHeader title="วิเคราะห์เป้าหมายที่ล่าช้า" subtitle="เทียบความคืบหน้ากับเวลาที่ผ่านไป" icon={<AlertTriangle className="h-4 w-4" />} />
          <div className="grid gap-2 px-4 pb-4">
            {late.length === 0 ? (
              <p className="rounded-lg bg-success-soft px-3 py-3 text-xs text-success">✓ ไม่มีเป้าหมายที่ล่าช้า ทุกเป้าหมายเป็นไปตามแผน</p>
            ) : (
              late.map(({ g, p }) => (
                <button key={g.id} onClick={() => setParams({ id: g.id })} className="rounded-lg border border-border p-3 text-left hover:bg-surface-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{g.title}</span>
                    <Badge tone={HEALTH_TONE[p.health]}>{GOAL_HEALTH_LABEL[p.health]}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted">{paceExplanation(p)}</p>
                  <p className="mt-1 text-xs text-fg-2">💡 {paceAdvice(p)}</p>
                </button>
              ))
            )}
            <p className="mt-1 text-[11px] text-muted">เกณฑ์: ห่างจากแผนไม่เกิน 10% = ตามแผน · 10–25% = เสี่ยง · เกิน 25% = ล่าช้า</p>
          </div>
        </Card>
      </div>

      {detail && <GoalDetail goal={detail.g} pace={detail.p} milestones={detail.ms} onClose={() => setParams({})} />}
    </div>
  )
}

export function paceExplanation(p: GoalPace) {
  if (p.health === 'overdue') return `เลย deadline มา ${-(p.daysLeft ?? 0)} วัน · ทำได้ ${pct(p.progress)}`
  if (p.expected === null) return `ทำได้ ${pct(p.progress)}`
  return `ทำได้ ${pct(p.progress)} · ตามเวลาควรอยู่ที่ ${pct(p.expected)} · เหลือ ${p.daysLeft} วัน`
}

export function paceAdvice(p: GoalPace) {
  if (p.health === 'overdue') return 'ปรับ deadline ใหม่ให้สมจริง หรือปิดเป้าหมายหากไม่สำคัญแล้ว'
  if (p.health === 'behind') return 'แตก milestone ถัดไปให้เล็กลง และจองเวลาในปฏิทินสัปดาห์นี้'
  return 'เพิ่มงานที่เชื่อมกับเป้าหมายนี้ใน Planner 1–2 งานสัปดาห์นี้'
}

function GoalCard({ goal: g, pace: p, milestones, onOpen }: { goal: Goal; pace: GoalPace; milestones: Milestone[]; onOpen: () => void }) {
  const { today } = useApp()
  const tone = HEALTH_TONE[p.health]
  return (
    <Card className="cursor-pointer p-4 transition-colors hover:border-border-strong" onClick={onOpen}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap gap-1">
            <Badge tone="accent">{HORIZON_LABEL[g.horizon]}</Badge>
            {g.status !== 'active' ? <Badge>{GOAL_STATUS_LABEL[g.status]}</Badge> : <Badge tone={tone}>{GOAL_HEALTH_LABEL[p.health]}</Badge>}
            {g.category && <Badge>{g.category}</Badge>}
          </div>
          <h3 className="line-clamp-2 text-sm font-semibold text-fg">{g.title}</h3>
        </div>
        <span className="text-lg font-semibold tabular-nums">{Math.round(p.progress * 100)}%</span>
      </div>
      <ProgressBar value={p.progress} tone={BAR_TONE[tone]} className="mt-3" label={`ความคืบหน้า ${g.title}`} />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          {g.progressMode === 'numeric'
            ? `${g.currentValue.toLocaleString()} / ${g.targetValue?.toLocaleString()} ${g.unit}`
            : `${milestones.filter((m) => m.done).length}/${milestones.length} milestones`}
        </span>
        {g.deadline && (
          <span className={cn('inline-flex items-center gap-1', p.health === 'overdue' && 'text-danger')}>
            <CalendarClock className="h-3 w-3" />
            {relativeDay(g.deadline, today)}
            {p.daysLeft !== null && p.daysLeft > 0 && ` (${p.daysLeft} วัน)`}
          </span>
        )}
      </div>
    </Card>
  )
}

/* ---------------- Detail ---------------- */

function GoalDetail({ goal: g, pace: p, milestones, onClose }: { goal: Goal; pace: GoalPace; milestones: Milestone[]; onClose: () => void }) {
  const { today } = useApp()
  const dialogs = useDialogs()
  const toast = useToast()
  const confirm = useConfirm()
  const logs = useLiveQuery(() => db.goalLogs.where('goalId').equals(g.id).reverse().sortBy('date'), [g.id])
  const tasks = useLiveQuery(() => db.tasks.where('goalId').equals(g.id).toArray(), [g.id])
  const [msTitle, setMsTitle] = useState('')
  const [msDue, setMsDue] = useState('')
  const [logVal, setLogVal] = useState('')
  const [logNote, setLogNote] = useState('')
  const [logDate, setLogDate] = useState(today)
  const [err, setErr] = useState<Record<string, string>>({})
  const sortedMs = [...milestones].sort((a, b) => a.order - b.order)
  const tone = HEALTH_TONE[p.health]

  async function addMs(e: FormEvent) {
    e.preventDefault()
    try {
      await addMilestone(g.id, msTitle, msDue || null)
      setMsTitle('')
      setMsDue('')
      setErr({})
    } catch (e) {
      if (e instanceof ValidationError) setErr({ ms: Object.values(e.fields)[0] })
      else toast.error(e)
    }
  }

  async function addLog(e: FormEvent) {
    e.preventDefault()
    const value = numOrNull(logVal)
    if (g.progressMode === 'numeric' && value === null) {
      setErr({ log: 'กรุณาใส่ตัวเลขความคืบหน้า' })
      return
    }
    if (g.progressMode === 'milestones' && !logNote.trim()) {
      setErr({ log: 'กรุณาเขียนบันทึกความคืบหน้า' })
      return
    }
    try {
      await logGoalProgress(g.id, { date: logDate, value, note: logNote })
      setLogVal('')
      setLogNote('')
      setErr({})
      toast.success('บันทึกความคืบหน้าแล้ว')
    } catch (e) {
      if (e instanceof ValidationError) setErr({ log: Object.values(e.fields)[0] })
      else toast.error(e)
    }
  }

  async function remove() {
    if (!(await confirm({ title: 'ลบเป้าหมายนี้?', message: `“${g.title}” พร้อม milestones และบันทึกความคืบหน้าจะถูกลบ (งานที่เชื่อมไว้จะยังอยู่ แต่ถูกยกเลิกการเชื่อม)`, confirmLabel: 'ลบเป้าหมาย', danger: true }))) return
    try {
      await deleteGoal(g.id)
      toast.success('ลบเป้าหมายแล้ว')
      onClose()
    } catch (e) {
      toast.error(e)
    }
  }

  const setStatus = (status: Goal['status']) => updateGoal(g.id, { status }).then(() => toast.success(`เปลี่ยนสถานะเป็น “${GOAL_STATUS_LABEL[status]}”`), toast.error)

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={g.title}
      description={`${HORIZON_LABEL[g.horizon]} · เริ่ม ${formatDate(g.startDate)}${g.deadline ? ` · Deadline ${formatDate(g.deadline)}` : ''}`}
      footer={
        <>
          <Button variant="ghost" className="mr-auto text-danger" onClick={remove}>
            <Trash2 className="h-3.5 w-3.5" /> ลบ
          </Button>
          {g.status === 'active' && (
            <Button onClick={() => setStatus('paused')}>
              <Pause className="h-3.5 w-3.5" /> พักไว้
            </Button>
          )}
          {g.status !== 'active' && (
            <Button onClick={() => setStatus('active')}>
              <Play className="h-3.5 w-3.5" /> ดำเนินการต่อ
            </Button>
          )}
          {g.status !== 'completed' && (
            <Button variant="primary" onClick={() => setStatus('completed')}>
              <CheckCircle2 className="h-3.5 w-3.5" /> ทำสำเร็จ
            </Button>
          )}
          <Button
            onClick={() => {
              onClose()
              dialogs.openGoal(g)
            }}
          >
            <Pencil className="h-3.5 w-3.5" /> แก้ไข
          </Button>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-[200px_1fr]">
        <div className="flex flex-col items-center gap-2 text-center">
          <ProgressRing value={p.progress} size={120} stroke={10}>
            <span className="text-2xl font-semibold">{Math.round(p.progress * 100)}%</span>
          </ProgressRing>
          <Badge tone={tone}>{g.status === 'active' ? GOAL_HEALTH_LABEL[p.health] : GOAL_STATUS_LABEL[g.status]}</Badge>
          <p className="text-xs text-muted">{paceExplanation(p)}</p>
          {p.expected !== null && g.status === 'active' && (
            <div className="w-full text-left text-[11px] text-muted">
              <div className="mb-1 flex justify-between">
                <span>จริง</span>
                <span>{pct(p.progress)}</span>
              </div>
              <ProgressBar value={p.progress} tone={BAR_TONE[tone]} label="ความคืบหน้าจริง" />
              <div className="mt-2 mb-1 flex justify-between">
                <span>ตามเวลา</span>
                <span>{pct(p.expected)}</span>
              </div>
              <ProgressBar value={p.expected} tone="accent" className="opacity-50" label="ความคืบหน้าที่ควรเป็น" />
            </div>
          )}
        </div>

        <div className="grid content-start gap-6">
          {g.description && <p className="text-sm whitespace-pre-wrap text-fg-2">{g.description}</p>}

          {g.progressMode === 'milestones' && (
            <section>
              <h4 className="mb-2 text-sm font-semibold">
                Milestones ({milestones.filter((m) => m.done).length}/{milestones.length})
              </h4>
              <ul className="grid gap-1">
                {sortedMs.map((m) => (
                  <MilestoneRow key={m.id} m={m} />
                ))}
              </ul>
              <form onSubmit={addMs} className="mt-2 flex flex-wrap gap-2">
                <Input value={msTitle} onChange={(e) => setMsTitle(e.target.value)} placeholder="เพิ่ม milestone…" aria-label="ชื่อ milestone ใหม่" className="min-w-[180px] flex-1" invalid={!!err.ms} maxLength={150} />
                <Input type="date" value={msDue} onChange={(e) => setMsDue(e.target.value)} className="w-auto" aria-label="กำหนดเสร็จของ milestone" />
                <Button type="submit" disabled={!msTitle.trim()}>
                  <Plus className="h-4 w-4" /> เพิ่ม
                </Button>
              </form>
              {err.ms && <p className="mt-1 text-xs text-danger">{err.ms}</p>}
            </section>
          )}

          <section>
            <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <TrendingUp className="h-4 w-4" /> บันทึกความคืบหน้า
            </h4>
            <form onSubmit={addLog} className="grid gap-2 sm:grid-cols-[auto_1fr_auto]">
              {g.progressMode === 'numeric' ? (
                <Field>
                  <Input type="number" step="any" value={logVal} onChange={(e) => setLogVal(e.target.value)} placeholder={`ค่าปัจจุบัน (${g.unit || 'หน่วย'})`} aria-label="ค่าปัจจุบัน" className="sm:w-40" />
                </Field>
              ) : (
                <Input type="date" value={logDate} max={today} onChange={(e) => setLogDate(e.target.value)} aria-label="วันที่" className="sm:w-40" />
              )}
              <Input value={logNote} onChange={(e) => setLogNote(e.target.value)} placeholder="บันทึก (เช่น ฝากเพิ่ม 5,000)" aria-label="บันทึกความคืบหน้า" maxLength={1000} />
              <Button type="submit">บันทึก</Button>
            </form>
            {err.log && <p className="mt-1 text-xs text-danger">{err.log}</p>}
            {g.progressMode === 'numeric' && (
              <p className="mt-1 text-xs text-muted">
                ปัจจุบัน {g.currentValue.toLocaleString()} {g.unit} · เริ่ม {g.startValue.toLocaleString()} → เป้า {g.targetValue?.toLocaleString()}
              </p>
            )}
            <ul className="mt-3 grid gap-1">
              {logs?.length === 0 && <li className="text-xs text-muted">ยังไม่มีบันทึก</li>}
              {logs?.map((l) => (
                <li key={l.id} className="group flex items-start gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                  <span className="w-20 shrink-0 text-xs text-muted">{formatDate(l.date, 'short')}</span>
                  <span className="flex-1">
                    {l.value !== null && (
                      <b className="mr-2 tabular-nums">
                        {l.value.toLocaleString()} {g.unit}
                      </b>
                    )}
                    <span className="text-fg-2">{l.note}</span>
                  </span>
                  <button
                    className="text-muted opacity-0 group-hover:opacity-100 hover:text-danger focus:opacity-100"
                    aria-label="ลบบันทึก"
                    onClick={async () => {
                      if (await confirm({ title: 'ลบบันทึกนี้?', confirmLabel: 'ลบ', danger: true })) deleteGoalLog(l.id).catch(toast.error)
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <div className="mb-1 flex items-center justify-between">
              <h4 className="text-sm font-semibold">งานที่เชื่อมกับเป้าหมาย</h4>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  onClose()
                  dialogs.openTask({ goalId: g.id })
                }}
              >
                <Plus className="h-3.5 w-3.5" /> เพิ่มงาน
              </Button>
            </div>
            {tasks?.length ? tasks.map((t) => <TaskItem key={t.id} task={t} compact />) : <p className="text-xs text-muted">ยังไม่มีงานที่เชื่อม — การแตกเป้าหมายเป็นงานรายวันช่วยให้คืบหน้าเร็วขึ้น</p>}
          </section>
        </div>
      </div>
    </Modal>
  )
}

function MilestoneRow({ m }: { m: Milestone }) {
  const { today } = useApp()
  const toast = useToast()
  const confirm = useConfirm()
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(m.title)
  const save = async () => {
    setEditing(false)
    if (title.trim() && title !== m.title) await updateMilestone(m.id, { title }).catch(toast.error)
    else setTitle(m.title)
  }
  const late = !m.done && m.dueDate && m.dueDate < today
  return (
    <li className="group flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2">
      <button
        onClick={() => toggleMilestone(m).catch(toast.error)}
        aria-pressed={m.done}
        aria-label={m.done ? `ยกเลิกเสร็จ ${m.title}` : `ทำเครื่องหมายเสร็จ ${m.title}`}
        className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-full border-2', m.done ? 'border-success bg-success text-white' : 'border-border-strong hover:border-accent')}
      >
        {m.done && <Check className="h-3 w-3" strokeWidth={3} />}
      </button>
      {editing ? (
        <Input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
            if (e.key === 'Escape') {
              setTitle(m.title)
              setEditing(false)
            }
          }}
          className="h-7"
          aria-label="แก้ชื่อ milestone"
        />
      ) : (
        <button onDoubleClick={() => setEditing(true)} onClick={() => setEditing(true)} className={cn('flex-1 text-left text-sm', m.done ? 'text-muted line-through' : 'text-fg')}>
          {m.title}
        </button>
      )}
      {m.dueDate && <span className={cn('text-xs', late ? 'text-danger' : 'text-muted')}>{relativeDay(m.dueDate, today)}</span>}
      <button
        className="text-muted opacity-0 group-hover:opacity-100 hover:text-danger focus:opacity-100"
        aria-label={`ลบ milestone ${m.title}`}
        onClick={async () => {
          if (await confirm({ title: 'ลบ milestone?', message: m.title, confirmLabel: 'ลบ', danger: true })) deleteMilestone(m.id).catch(toast.error)
        }}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </li>
  )
}
