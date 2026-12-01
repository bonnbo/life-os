import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'
import { Activity, BedDouble, Brain, HeartPulse, Info, Pencil, Plus, Trash2, Zap } from 'lucide-react'
import { db } from '@/db/db'
import type { HealthLog } from '@/domain/schemas'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { Button, Card, CardHeader, CardSkeleton, EmptyState, PageHeader, Segmented } from '@/components/ui/primitives'
import { useConfirm, useToast } from '@/components/feedback'
import { axisProps, ChartTooltip, Legend, useChartColors } from '@/components/charts'
import { healthSummary, sleepEnergyRelation, type HealthSummary } from '@/lib/analytics'
import { addDays, eachDay, endOfWeek, formatDate, startOfWeek } from '@/lib/date'
import { cn, round } from '@/lib/utils'
import { deleteHealthLog } from '@/services/health'

export function HealthPage() {
  const { today, settings } = useApp()
  const dialogs = useDialogs()
  const [params, setParams] = useSearchParams()
  const [range, setRange] = useState<'14' | '30' | '90'>('30')
  const logs = useLiveQuery(() => db.healthLogs.orderBy('date').toArray(), [])
  const c = useChartColors()

  useEffect(() => {
    if (params.get('checkin')) {
      dialogs.openHealth()
      setParams({}, { replace: true })
    }
  }, [params, setParams, dialogs])

  const todayLog = logs?.find((l) => l.date === today)
  const ws = startOfWeek(today, settings.weekStartsOn)
  const thisWeek = useMemo(() => (logs ? healthSummary(logs, ws, endOfWeek(today, settings.weekStartsOn)) : null), [logs, ws, today, settings.weekStartsOn])
  const lastWeek = useMemo(() => (logs ? healthSummary(logs, addDays(ws, -7), addDays(ws, -1)) : null), [logs, ws])

  const series = useMemo(() => {
    if (!logs) return []
    const from = addDays(today, -(Number(range) - 1))
    const byDate = new Map(logs.map((l) => [l.date, l]))
    return eachDay(from, today).map((d) => {
      const l = byDate.get(d)
      return {
        date: d,
        sleepHours: l?.sleepHours ?? null,
        energy: l?.energy ?? null,
        focus: l?.focus ?? null,
        mentalFatigue: l?.mentalFatigue ?? null,
        weight: l?.weight ?? null,
      }
    })
  }, [logs, range, today])

  const relation = useMemo(() => (logs ? sleepEnergyRelation(logs.filter((l) => l.date >= addDays(today, -89))) : null), [logs, today])
  const hasWeight = series.some((s) => s.weight !== null)
  const tickFmt = (d: string) => formatDate(d, 'short')
  const interval = range === '14' ? 1 : range === '30' ? 4 : 13

  return (
    <div>
      <PageHeader
        title="Health & Brain Care"
        description="บันทึกการนอน พลังงาน และสมาธิ เพื่อเข้าใจตัวเองมากขึ้น"
        actions={
          <Button variant="primary" onClick={() => dialogs.openHealth()}>
            <Plus className="h-4 w-4" /> {todayLog ? 'แก้ไขเช็กอินวันนี้' : 'เช็กอินวันนี้'}
          </Button>
        }
      />

      {!logs ? (
        <Card>
          <CardSkeleton rows={4} />
        </Card>
      ) : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Metric icon={<BedDouble className="h-4 w-4" />} label="นอนเฉลี่ย (สัปดาห์นี้)" value={thisWeek?.sleepHours} prev={lastWeek?.sleepHours} unit="ชม." goodUp />
            <Metric icon={<HeartPulse className="h-4 w-4" />} label="คุณภาพการนอน" value={thisWeek?.sleepQuality} prev={lastWeek?.sleepQuality} unit="/5" goodUp />
            <Metric icon={<Zap className="h-4 w-4" />} label="พลังงาน" value={thisWeek?.energy} prev={lastWeek?.energy} unit="/10" goodUp />
            <Metric icon={<Brain className="h-4 w-4" />} label="สมาธิ" value={thisWeek?.focus} prev={lastWeek?.focus} unit="/10" goodUp />
            <Metric icon={<Activity className="h-4 w-4" />} label="ความล้าทางความคิด" value={thisWeek?.mentalFatigue} prev={lastWeek?.mentalFatigue} unit="/10" goodUp={false} />
          </div>

          {logs.length === 0 ? (
            <Card>
              <EmptyState
                icon={<HeartPulse className="h-6 w-6" />}
                title="ยังไม่มีบันทึกสุขภาพ"
                description="เช็กอินวันละครั้ง ใช้เวลาไม่ถึง 1 นาที แล้วระบบจะแสดงแนวโน้มและความสัมพันธ์ให้"
                action={
                  <Button variant="primary" size="sm" onClick={() => dialogs.openHealth()}>
                    เช็กอินครั้งแรก
                  </Button>
                }
              />
            </Card>
          ) : (
            <>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">แนวโน้ม</h2>
                <Segmented
                  value={range}
                  onChange={setRange}
                  size="sm"
                  options={[
                    { value: '14', label: '14 วัน' },
                    { value: '30', label: '30 วัน' },
                    { value: '90', label: '90 วัน' },
                  ]}
                />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader title="ชั่วโมงการนอน" subtitle="เส้นประ = เป้าหมาย 7 ชม." icon={<BedDouble className="h-4 w-4" />} />
                  <div className="h-56 px-2 pb-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={series} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke={c.grid} />
                        <XAxis dataKey="date" {...axisProps(c)} tickFormatter={tickFmt} interval={interval} />
                        <YAxis {...axisProps(c)} domain={[0, 12]} ticks={[0, 4, 8, 12]} />
                        <ReferenceLine y={7} stroke={c.muted} strokeDasharray="4 4" />
                        <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip labelFormatter={(l) => formatDate(String(l), 'long')} formatter={(v) => (v == null ? 'ไม่ได้บันทึก' : `${v} ชม.`)} />} />
                        <Bar dataKey="sleepHours" name="การนอน" fill={c.s1} radius={[4, 4, 0, 0]} maxBarSize={16} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
                <Card>
                  <CardHeader title="พลังงาน · สมาธิ · ความล้า" subtitle="คะแนน 1–10" icon={<Zap className="h-4 w-4" />} action={<Legend items={[{ label: 'พลังงาน', color: c.s1 }, { label: 'สมาธิ', color: c.s2 }, { label: 'ความล้า', color: c.s3 }]} />} />
                  <div className="h-56 px-2 pb-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={series} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke={c.grid} />
                        <XAxis dataKey="date" {...axisProps(c)} tickFormatter={tickFmt} interval={interval} />
                        <YAxis {...axisProps(c)} domain={[0, 10]} ticks={[0, 5, 10]} />
                        <Tooltip cursor={{ stroke: c.muted, strokeDasharray: '3 3' }} content={<ChartTooltip labelFormatter={(l) => formatDate(String(l), 'long')} formatter={(v) => (v == null ? '–' : `${v}/10`)} />} />
                        <Line dataKey="energy" name="พลังงาน" stroke={c.s1} strokeWidth={2} dot={{ r: 2.5 }} activeDot={{ r: 5, strokeWidth: 2, stroke: c.surface }} connectNulls />
                        <Line dataKey="focus" name="สมาธิ" stroke={c.s2} strokeWidth={2} dot={{ r: 2.5 }} activeDot={{ r: 5, strokeWidth: 2, stroke: c.surface }} connectNulls />
                        <Line dataKey="mentalFatigue" name="ความล้า" stroke={c.s3} strokeWidth={2} dot={{ r: 2.5 }} activeDot={{ r: 5, strokeWidth: 2, stroke: c.surface }} connectNulls />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card>
                  <CardHeader title="การนอน ↔ พลังงาน" subtitle="แต่ละจุด = 1 วัน (90 วันล่าสุด)" icon={<Info className="h-4 w-4" />} />
                  <div className="grid gap-4 px-5 pb-5 sm:grid-cols-[1fr_200px]">
                    <div className="h-52">
                      {relation && relation.n >= 2 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <ScatterChart margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                            <CartesianGrid stroke={c.grid} />
                            <XAxis type="number" dataKey="x" name="ชั่วโมงนอน" unit="h" {...axisProps(c)} domain={[0, 12]} ticks={[0, 4, 8, 12]} />
                            <YAxis type="number" dataKey="y" name="พลังงาน" {...axisProps(c)} domain={[0, 10]} ticks={[0, 5, 10]} />
                            <ZAxis range={[60, 60]} />
                            <Tooltip
                              cursor={{ strokeDasharray: '3 3', stroke: c.muted }}
                              content={({ active, payload }) =>
                                active && payload?.length ? (
                                  <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop">
                                    <div className="font-medium">{formatDate(String((payload[0].payload as { d: string }).d), 'long')}</div>
                                    <div className="text-fg-2">
                                      นอน {(payload[0].payload as { x: number }).x} ชม. · พลังงาน {(payload[0].payload as { y: number }).y}/10
                                    </div>
                                  </div>
                                ) : null
                              }
                            />
                            <Scatter
                              data={logs.filter((l) => l.date >= addDays(today, -89) && l.sleepHours !== null && l.energy !== null).map((l) => ({ x: l.sleepHours, y: l.energy, d: l.date }))}
                              fill={c.s1}
                              stroke={c.surface}
                              strokeWidth={2}
                            />
                          </ScatterChart>
                        </ResponsiveContainer>
                      ) : (
                        <EmptyState compact title="ข้อมูลยังไม่พอ" description="ต้องบันทึกทั้งชั่วโมงนอนและพลังงานอย่างน้อย 2 วัน" />
                      )}
                    </div>
                    <RelationSummary rel={relation} />
                  </div>
                </Card>

                <Card>
                  <CardHeader title={hasWeight ? 'น้ำหนัก' : 'การออกกำลังกาย'} subtitle={hasWeight ? 'กิโลกรัม' : 'นาทีต่อวัน'} icon={<Activity className="h-4 w-4" />} />
                  <div className="h-56 px-2 pb-4">
                    <ResponsiveContainer width="100%" height="100%">
                      {hasWeight ? (
                        <LineChart data={series} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                          <CartesianGrid vertical={false} stroke={c.grid} />
                          <XAxis dataKey="date" {...axisProps(c)} tickFormatter={tickFmt} interval={interval} />
                          <YAxis {...axisProps(c)} domain={['dataMin - 1', 'dataMax + 1']} tickFormatter={(v: number) => round(v, 1).toString()} allowDecimals />
                          <Tooltip content={<ChartTooltip labelFormatter={(l) => formatDate(String(l), 'long')} formatter={(v) => (v == null ? '–' : `${v} กก.`)} />} />
                          <Line dataKey="weight" name="น้ำหนัก" stroke={c.s1} strokeWidth={2} dot={{ r: 2.5 }} connectNulls />
                        </LineChart>
                      ) : (
                        <BarChart data={eachDay(addDays(today, -(Number(range) - 1)), today).map((d) => ({ date: d, m: logs.find((l) => l.date === d)?.exerciseMinutes ?? null }))} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                          <CartesianGrid vertical={false} stroke={c.grid} />
                          <XAxis dataKey="date" {...axisProps(c)} tickFormatter={tickFmt} interval={interval} />
                          <YAxis {...axisProps(c)} />
                          <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip labelFormatter={(l) => formatDate(String(l), 'long')} formatter={(v) => (v == null ? '–' : `${v} นาที`)} />} />
                          <Bar dataKey="m" name="ออกกำลังกาย" fill={c.s3} radius={[4, 4, 0, 0]} maxBarSize={16} />
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </Card>
              </div>

              <WeeklyHealth thisWeek={thisWeek!} lastWeek={lastWeek!} />
              <HistoryTable logs={logs} />
            </>
          )}
        </>
      )}
    </div>
  )
}

function Metric({ icon, label, value, prev, unit, goodUp }: { icon: React.ReactNode; label: string; value?: number | null; prev?: number | null; unit: string; goodUp: boolean }) {
  const delta = value != null && prev != null ? value - prev : null
  const good = delta === null || Math.abs(delta) < 0.05 ? null : goodUp ? delta > 0 : delta < 0
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs text-muted">
        {icon}
        {label}
      </div>
      <div className="mt-1.5 text-2xl font-semibold tabular-nums">
        {value != null ? round(value) : '–'}
        <span className="ml-0.5 text-sm font-normal text-muted">{value != null && unit}</span>
      </div>
      <div className={cn('text-xs', good === null ? 'text-muted' : good ? 'text-success' : 'text-warning')}>
        {delta === null ? 'ยังไม่มีข้อมูลเทียบ' : `${delta > 0 ? '▲' : delta < 0 ? '▼' : '•'} ${Math.abs(round(delta))} จากสัปดาห์ก่อน`}
      </div>
    </Card>
  )
}

function RelationSummary({ rel }: { rel: ReturnType<typeof sleepEnergyRelation> | null }) {
  if (!rel) return null
  const label = { none: 'แทบไม่สัมพันธ์', weak: 'สัมพันธ์เล็กน้อย', moderate: 'สัมพันธ์ปานกลาง', strong: 'สัมพันธ์ชัดเจน', insufficient: 'ข้อมูลยังไม่พอ' }[rel.strength]
  return (
    <div className="grid content-start gap-2 text-xs">
      <div>
        <div className="text-muted">ความสัมพันธ์</div>
        <div className="text-base font-semibold text-fg">{label}</div>
        {rel.r !== null && <div className="text-muted">r = {round(rel.r, 2)} · {rel.n} วัน</div>}
      </div>
      {rel.energyWhenGoodSleep !== null && (
        <div className="rounded-lg bg-surface-2 p-2">
          นอน ≥ {rel.threshold} ชม. → พลังงานเฉลี่ย <b>{round(rel.energyWhenGoodSleep)}</b>
        </div>
      )}
      {rel.energyWhenShortSleep !== null && (
        <div className="rounded-lg bg-surface-2 p-2">
          นอน &lt; {rel.threshold} ชม. → พลังงานเฉลี่ย <b>{round(rel.energyWhenShortSleep)}</b>
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-muted">
        เป็นการวิเคราะห์ทางสถิติจากข้อมูลที่คุณบันทึกเท่านั้น ไม่ใช่การวินิจฉัยทางการแพทย์ หากมีปัญหาสุขภาพควรปรึกษาแพทย์
      </p>
    </div>
  )
}

function WeeklyHealth({ thisWeek, lastWeek }: { thisWeek: HealthSummary; lastWeek: HealthSummary }) {
  const rows: [string, keyof HealthSummary, string][] = [
    ['จำนวนวันที่บันทึก', 'days', 'วัน'],
    ['นอนเฉลี่ย', 'sleepHours', 'ชม.'],
    ['คุณภาพการนอน', 'sleepQuality', '/5'],
    ['พลังงาน', 'energy', '/10'],
    ['สมาธิ', 'focus', '/10'],
    ['ความล้าทางความคิด', 'mentalFatigue', '/10'],
    ['ออกกำลังกาย', 'exerciseMinutes', 'นาที'],
    ['วันที่ออกกำลังกาย', 'exerciseDays', 'วัน'],
  ]
  const f = (v: number | null) => (v === null ? '–' : round(v).toLocaleString())
  return (
    <Card className="mt-4">
      <CardHeader title="Weekly Health Analytics" subtitle="สัปดาห์นี้เทียบสัปดาห์ก่อน" />
      <div className="overflow-x-auto px-5 pb-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-2 font-medium">ตัวชี้วัด</th>
              <th className="py-2 text-right font-medium">สัปดาห์นี้</th>
              <th className="py-2 text-right font-medium">สัปดาห์ก่อน</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map(([label, k, unit]) => (
              <tr key={k}>
                <td className="py-2 text-fg-2">{label}</td>
                <td className="py-2 text-right font-medium tabular-nums">
                  {f(thisWeek[k] as number | null)} <span className="text-xs text-muted">{unit}</span>
                </td>
                <td className="py-2 text-right text-muted tabular-nums">{f(lastWeek[k] as number | null)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function HistoryTable({ logs }: { logs: HealthLog[] }) {
  const dialogs = useDialogs()
  const toast = useToast()
  const confirm = useConfirm()
  const [limit, setLimit] = useState(14)
  const rows = [...logs].reverse()
  const v = (x: number | null, u = '') => (x === null ? <span className="text-muted">–</span> : `${x}${u}`)
  return (
    <Card className="mt-4">
      <CardHeader title="ประวัติการบันทึก" subtitle={`${logs.length} วัน`} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-y border-border text-left text-xs text-muted">
              <th className="px-5 py-2 font-medium">วันที่</th>
              <th className="px-2 py-2 text-right font-medium">นอน</th>
              <th className="px-2 py-2 text-right font-medium">คุณภาพ</th>
              <th className="px-2 py-2 text-right font-medium">พลังงาน</th>
              <th className="px-2 py-2 text-right font-medium">สมาธิ</th>
              <th className="px-2 py-2 text-right font-medium">ความล้า</th>
              <th className="px-2 py-2 text-right font-medium">น้ำหนัก</th>
              <th className="px-2 py-2 text-right font-medium">ออกกำลัง</th>
              <th className="px-5 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.slice(0, limit).map((l) => (
              <tr key={l.id} className="hover:bg-surface-2/50">
                <td className="px-5 py-2 whitespace-nowrap">{formatDate(l.date, 'medium')}</td>
                <td className="px-2 py-2 text-right tabular-nums">{v(l.sleepHours, 'h')}</td>
                <td className="px-2 py-2 text-right tabular-nums">{v(l.sleepQuality)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{v(l.energy)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{v(l.focus)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{v(l.mentalFatigue)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{v(l.weight)}</td>
                <td className="px-2 py-2 text-right tabular-nums">
                  {v(l.exerciseMinutes, '′')} {l.exerciseType && <span className="text-xs text-muted">{l.exerciseType}</span>}
                </td>
                <td className="px-5 py-2 text-right whitespace-nowrap">
                  <Button variant="ghost" size="icon-sm" onClick={() => dialogs.openHealth(l.date)} aria-label={`แก้ไข ${formatDate(l.date)}`}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`ลบ ${formatDate(l.date)}`}
                    onClick={async () => {
                      if (await confirm({ title: 'ลบบันทึกสุขภาพ?', message: `บันทึกวันที่ ${formatDate(l.date, 'long')} จะถูกลบ`, confirmLabel: 'ลบ', danger: true })) {
                        await deleteHealthLog(l.id).catch(toast.error)
                        toast.success('ลบแล้ว', { label: 'เลิกทำ', onClick: () => void db.healthLogs.put(l) })
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > limit && (
        <div className="border-t border-border p-3 text-center">
          <Button variant="ghost" size="sm" onClick={() => setLimit((x) => x + 30)}>
            แสดงเพิ่ม
          </Button>
        </div>
      )}
    </Card>
  )
}
