import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarCheck, Check, ChevronLeft, ChevronRight, Circle, HeartPulse, Repeat, Sparkles, Target, Trash2 } from 'lucide-react'
import { db } from '@/db/db'
import { useApp } from '@/app/AppProvider'
import { Badge, Button, Card, CardHeader, CardSkeleton, PageHeader, ProgressBar, StatTile } from '@/components/ui/primitives'
import { Field, ScalePicker, Textarea } from '@/components/ui/form'
import { useConfirm, useToast } from '@/components/feedback'
import { buildLifeContext, getProvider, type LifeData } from '@/ai'
import { goalPace, habitCompletion, healthSummary, logIndex, taskCompletion } from '@/lib/analytics'
import { addDays, formatDate, isLocalDate, minDate, startOfWeek } from '@/lib/date'
import { cn, pct, round } from '@/lib/utils'
import { deleteWeeklyReview, upsertWeeklyReview } from '@/services/reviews'
import { GOAL_HEALTH_LABEL } from '@/domain/labels'
import { HEALTH_TONE } from '@/features/goals/GoalsPage'

export function ReviewPage() {
  const { today, settings } = useApp()
  const [params, setParams] = useSearchParams()
  const qWeek = params.get('week')
  const ws = startOfWeek(qWeek && isLocalDate(qWeek) ? qWeek : today, settings.weekStartsOn)
  const we = addDays(ws, 6)
  const effectiveEnd = minDate(we, today)
  const setWeek = (d: string) => setParams({ week: d }, { replace: true })

  const data = useLiveQuery(async () => {
    const [tasks, habits, habitLogs, goals, milestones, healthLogs, goalLogs, reviews] = await Promise.all([
      db.tasks.toArray(),
      db.habits.filter((h) => !h.archived).toArray(),
      db.habitLogs.toArray(),
      db.goals.toArray(),
      db.milestones.toArray(),
      db.healthLogs.toArray(),
      db.goalLogs.toArray(),
      db.weeklyReviews.orderBy('weekStart').reverse().toArray(),
    ])
    return { tasks, habits, habitLogs, goals, milestones, healthLogs, goalLogs, reviews }
  }, [])

  const summary = useMemo(() => {
    if (!data) return null
    const inWeek = (d: string | null) => !!d && d >= ws && d <= we
    const tc = taskCompletion(data.tasks, ws, we)
    const completed = data.tasks.filter((t) => t.status === 'completed' && (inWeek(t.date) || inWeek(t.completedAt?.slice(0, 10) ?? null)))
    const unfinished = data.tasks.filter((t) => t.status !== 'completed' && inWeek(t.date))
    const idx = logIndex(data.habitLogs)
    const habits = data.habits
      .filter((h) => h.startDate <= we)
      .map((h) => ({ h, c: habitCompletion(h, idx, ws, effectiveEnd) }))
      .filter((x) => x.c.total > 0)
    const habitRate = (() => {
      const tot = habits.reduce((s, x) => s + x.c.total, 0)
      return tot ? habits.reduce((s, x) => s + x.c.done, 0) / tot : null
    })()
    const health = healthSummary(data.healthLogs, ws, we)
    const prevHealth = healthSummary(data.healthLogs, addDays(ws, -7), addDays(ws, -1))
    const goals = data.goals
      .filter((g) => g.status === 'active' || (g.completedAt && inWeek(g.completedAt.slice(0, 10))))
      .map((g) => ({
        g,
        pace: goalPace(g, data.milestones, effectiveEnd),
        msDone: data.milestones.filter((m) => m.goalId === g.id && m.done && m.doneAt && inWeek(m.doneAt.slice(0, 10))).length,
        logs: data.goalLogs.filter((l) => l.goalId === g.id && inWeek(l.date)).length,
      }))
    return { tc, completed, unfinished, habits, habitRate, health, prevHealth, goals }
  }, [data, ws, we, effectiveEnd])

  const [ai, setAi] = useState<{ highlights: string[]; improvements: string[] } | null>(null)
  useEffect(() => {
    if (!data) return
    let alive = true
    const ctx = buildLifeContext(data as LifeData, { from: ws, to: effectiveEnd, ref: effectiveEnd })
    getProvider()
      .summarizeWeek(ctx)
      .then((r) => alive && setAi(r))
      .catch(() => alive && setAi(null))
    return () => {
      alive = false
    }
  }, [data, ws, effectiveEnd])

  const existing = data?.reviews.find((r) => r.weekStart === ws)
  const isFuture = ws > today

  return (
    <div>
      <PageHeader
        title="Weekly Review"
        description="ทบทวนสัปดาห์ เพื่อวางแผนสัปดาห์ถัดไปให้ดีขึ้น"
        actions={
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => setWeek(addDays(ws, -7))} aria-label="สัปดาห์ก่อน">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-[180px] text-center text-sm font-semibold">
              {formatDate(ws, 'short')} – {formatDate(we, 'medium')}
            </span>
            <Button variant="ghost" size="icon" onClick={() => setWeek(addDays(ws, 7))} aria-label="สัปดาห์ถัดไป" disabled={addDays(ws, 7) > today}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => setParams({}, { replace: true })}>
              สัปดาห์นี้
            </Button>
          </div>
        }
      />

      {!summary || !data ? (
        <Card>
          <CardSkeleton rows={6} />
        </Card>
      ) : isFuture ? (
        <Card className="p-8 text-center text-sm text-muted">ยังไม่ถึงสัปดาห์นี้</Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
          <div className="grid content-start gap-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatTile label="งานสำเร็จ" value={`${summary.tc.done}/${summary.tc.total}`} hint={summary.tc.rate !== null ? pct(summary.tc.rate) : 'ไม่มีงานที่กำหนดวัน'} />
              <StatTile label="Habit Performance" value={summary.habitRate !== null ? pct(summary.habitRate) : '–'} hint={`${summary.habits.length} นิสัย`} />
              <StatTile label="นอนเฉลี่ย" value={summary.health.sleepHours !== null ? `${round(summary.health.sleepHours)} ชม.` : '–'} hint={`บันทึก ${summary.health.days} วัน`} />
              <StatTile label="พลังงานเฉลี่ย" value={summary.health.energy !== null ? `${round(summary.health.energy)}/10` : '–'} hint={summary.prevHealth.energy !== null && summary.health.energy !== null ? `สัปดาห์ก่อน ${round(summary.prevHealth.energy)}` : ''} />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader title={`สิ่งที่ทำสำเร็จ (${summary.completed.length})`} icon={<Check className="h-4 w-4" />} />
                <ul className="max-h-72 overflow-y-auto px-5 pb-4 text-sm">
                  {summary.completed.length === 0 && <li className="text-xs text-muted">ยังไม่มีงานที่เสร็จในสัปดาห์นี้</li>}
                  {summary.completed.map((t) => (
                    <li key={t.id} className="flex gap-2 py-1">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                      <span className="text-fg-2">{t.title}</span>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card>
                <CardHeader title={`ยังไม่สำเร็จ (${summary.unfinished.length})`} icon={<Circle className="h-4 w-4" />} />
                <ul className="max-h-72 overflow-y-auto px-5 pb-4 text-sm">
                  {summary.unfinished.length === 0 && <li className="text-xs text-muted">ไม่มีงานค้าง 🎉</li>}
                  {summary.unfinished.map((t) => (
                    <li key={t.id} className="flex justify-between gap-2 py-1">
                      <span className="text-fg-2">{t.title}</span>
                      {t.date && <span className="shrink-0 text-xs text-muted">{formatDate(t.date, 'short')}</span>}
                    </li>
                  ))}
                </ul>
              </Card>
            </div>

            <Card>
              <CardHeader title="Habit Performance" icon={<Repeat className="h-4 w-4" />} />
              <div className="grid gap-3 px-5 pb-5">
                {summary.habits.length === 0 && <p className="text-xs text-muted">ไม่มีนิสัยที่ติดตามในสัปดาห์นี้</p>}
                {summary.habits.map(({ h, c }) => (
                  <div key={h.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1">
                    <span className="truncate text-sm">
                      {h.icon} {h.name}
                    </span>
                    <span className="text-xs text-muted tabular-nums">
                      {c.done}/{c.total} · {c.rate !== null ? pct(c.rate) : '–'}
                    </span>
                    <ProgressBar value={c.rate ?? 0} className="col-span-2" tone={c.rate !== null && c.rate >= 0.8 ? 'success' : c.rate !== null && c.rate < 0.5 ? 'warning' : 'accent'} label={h.name} />
                  </div>
                ))}
              </div>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader title="สุขภาพและพลังงาน" icon={<HeartPulse className="h-4 w-4" />} />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 px-5 pb-5 text-sm">
                  {(
                    [
                      ['การนอน', summary.health.sleepHours, summary.prevHealth.sleepHours, 'ชม.'],
                      ['คุณภาพการนอน', summary.health.sleepQuality, summary.prevHealth.sleepQuality, '/5'],
                      ['พลังงาน', summary.health.energy, summary.prevHealth.energy, '/10'],
                      ['สมาธิ', summary.health.focus, summary.prevHealth.focus, '/10'],
                      ['ความล้า', summary.health.mentalFatigue, summary.prevHealth.mentalFatigue, '/10'],
                    ] as const
                  ).map(([l, v, p, u]) => (
                    <div key={l}>
                      <dt className="text-xs text-muted">{l}</dt>
                      <dd className="font-medium tabular-nums">
                        {v !== null ? `${round(v)}${u}` : '–'}
                        {v !== null && p !== null && <span className="ml-1 text-xs font-normal text-muted">({v - p >= 0 ? '+' : ''}{round(v - p)})</span>}
                      </dd>
                    </div>
                  ))}
                  <div>
                    <dt className="text-xs text-muted">ออกกำลังกาย</dt>
                    <dd className="font-medium">
                      {summary.health.exerciseDays} วัน · {summary.health.exerciseMinutes} นาที
                    </dd>
                  </div>
                </dl>
              </Card>
              <Card>
                <CardHeader title="เป้าหมายที่คืบหน้า" icon={<Target className="h-4 w-4" />} />
                <ul className="grid gap-3 px-5 pb-5">
                  {summary.goals.length === 0 && <li className="text-xs text-muted">ไม่มีเป้าหมายที่กำลังดำเนินการ</li>}
                  {summary.goals.map(({ g, pace, msDone, logs }) => (
                    <li key={g.id}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate">{g.title}</span>
                        <Badge tone={HEALTH_TONE[pace.health]}>{GOAL_HEALTH_LABEL[pace.health]}</Badge>
                      </div>
                      <ProgressBar value={pace.progress} className="mt-1.5" label={g.title} />
                      <p className="mt-1 text-[11px] text-muted">
                        {pct(pace.progress)} · สัปดาห์นี้: {msDone} milestone, {logs} บันทึก
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>

          <div className="grid content-start gap-4">
            <Card className="border-accent/30">
              <CardHeader title="สรุปอัตโนมัติ" subtitle={getProvider().name} icon={<Sparkles className="h-4 w-4 text-accent" />} />
              <div className="grid gap-3 px-5 pb-5 text-sm">
                <div>
                  <h4 className="mb-1 text-xs font-semibold text-success">ไฮไลต์</h4>
                  <ul className="grid gap-1 text-fg-2">
                    {ai?.highlights.length ? ai.highlights.map((x) => <li key={x}>• {x}</li>) : <li className="text-xs text-muted">ยังไม่มีข้อมูลเพียงพอ</li>}
                  </ul>
                </div>
                <div>
                  <h4 className="mb-1 text-xs font-semibold text-warning">สิ่งที่ควรปรับในสัปดาห์ถัดไป</h4>
                  <ul className="grid gap-1 text-fg-2">
                    {ai?.improvements.length ? ai.improvements.map((x) => <li key={x}>• {x}</li>) : <li className="text-xs text-muted">ไม่มีข้อเสนอแนะ ทำได้ดีมาก!</li>}
                  </ul>
                </div>
              </div>
            </Card>
            <ReflectionForm
              key={ws}
              weekStart={ws}
              initial={existing}
              aiImprovements={ai?.improvements ?? []}
              metrics={{
                taskRate: summary.tc.rate,
                tasksDone: summary.tc.done,
                habitRate: summary.habitRate,
                sleepHours: summary.health.sleepHours,
                energy: summary.health.energy,
              }}
            />
            <PastReviews reviews={data.reviews} current={ws} onPick={setWeek} />
          </div>
        </div>
      )}
    </div>
  )
}

function ReflectionForm({
  weekStart,
  initial,
  aiImprovements,
  metrics,
}: {
  weekStart: string
  initial?: { wins: string; challenges: string; improvements: string; nextFocus: string; rating: number | null; id: string; updatedAt: string }
  aiImprovements: string[]
  metrics: Record<string, number | null>
}) {
  const toast = useToast()
  const confirm = useConfirm()
  const [v, setV] = useState({
    wins: initial?.wins ?? '',
    challenges: initial?.challenges ?? '',
    improvements: initial?.improvements ?? '',
    nextFocus: initial?.nextFocus ?? '',
    rating: initial?.rating ?? null,
  })
  const [saving, setSaving] = useState(false)
  const dirty = JSON.stringify(v) !== JSON.stringify({ wins: initial?.wins ?? '', challenges: initial?.challenges ?? '', improvements: initial?.improvements ?? '', nextFocus: initial?.nextFocus ?? '', rating: initial?.rating ?? null })

  async function save() {
    setSaving(true)
    try {
      await upsertWeeklyReview(weekStart, { ...v, metrics })
      toast.success('บันทึกการทบทวนแล้ว')
    } catch (e) {
      toast.error(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Reflection ของคุณ" subtitle={initial ? `บันทึกล่าสุด ${formatDate(initial.updatedAt.slice(0, 10), 'short')}` : 'ยังไม่ได้บันทึก'} icon={<CalendarCheck className="h-4 w-4" />} />
      <div className="grid gap-4 px-5 pb-5">
        <Field label="ภาพรวมสัปดาห์นี้ (1–5)">
          <ScalePicker ariaLabel="คะแนนสัปดาห์" min={1} max={5} value={v.rating} onChange={(rating) => setV((s) => ({ ...s, rating }))} labels={['แย่', 'ยอดเยี่ยม']} />
        </Field>
        <Field label="🏆 สิ่งที่ภูมิใจ / ทำได้ดี">
          {(id) => <Textarea id={id} rows={3} value={v.wins} onChange={(e) => setV((s) => ({ ...s, wins: e.target.value }))} />}
        </Field>
        <Field label="🧱 อุปสรรค / สิ่งที่ยังไม่สำเร็จ">
          {(id) => <Textarea id={id} rows={3} value={v.challenges} onChange={(e) => setV((s) => ({ ...s, challenges: e.target.value }))} />}
        </Field>
        <Field
          label="🔧 สิ่งที่จะปรับปรุง"
          hint={
            aiImprovements.length > 0 && !v.improvements ? (
              <button type="button" className="text-accent hover:underline" onClick={() => setV((s) => ({ ...s, improvements: aiImprovements.map((x) => `- ${x}`).join('\n') }))}>
                ใช้ข้อเสนอแนะจากสรุปอัตโนมัติ
              </button>
            ) : undefined
          }
        >
          {(id) => <Textarea id={id} rows={3} value={v.improvements} onChange={(e) => setV((s) => ({ ...s, improvements: e.target.value }))} />}
        </Field>
        <Field label="🎯 โฟกัสสัปดาห์หน้า (3 อย่าง)">
          {(id) => <Textarea id={id} rows={3} value={v.nextFocus} onChange={(e) => setV((s) => ({ ...s, nextFocus: e.target.value }))} placeholder={'1.\n2.\n3.'} />}
        </Field>
        <div className="flex items-center justify-between gap-2">
          {initial ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-danger"
              onClick={async () => {
                if (await confirm({ title: 'ลบการทบทวนสัปดาห์นี้?', confirmLabel: 'ลบ', danger: true })) {
                  await deleteWeeklyReview(initial.id).catch(toast.error)
                  setV({ wins: '', challenges: '', improvements: '', nextFocus: '', rating: null })
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> ลบ
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} loading={saving} disabled={!dirty && !!initial}>
            {initial ? 'บันทึกการแก้ไข' : 'บันทึกการทบทวน'}
          </Button>
        </div>
      </div>
    </Card>
  )
}

function PastReviews({ reviews, current, onPick }: { reviews: { id: string; weekStart: string; rating: number | null; metrics: Record<string, number | null> }[]; current: string; onPick: (d: string) => void }) {
  if (!reviews.length) return null
  return (
    <Card>
      <CardHeader title="ประวัติการทบทวน" subtitle={`${reviews.length} สัปดาห์`} />
      <ul className="max-h-72 overflow-y-auto px-2 pb-3">
        {reviews.map((r) => (
          <li key={r.id}>
            <button onClick={() => onPick(r.weekStart)} className={cn('flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2', r.weekStart === current && 'bg-surface-2')}>
              <span>สัปดาห์ {formatDate(r.weekStart, 'short')}</span>
              <span className="flex items-center gap-2 text-xs text-muted">
                {r.metrics.taskRate != null && <span>งาน {pct(r.metrics.taskRate)}</span>}
                {r.rating && <span>{'★'.repeat(r.rating)}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
}
