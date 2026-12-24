import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDown, ArrowUp, Database, Download, FileJson, HardDrive, Palette, Plus, RotateCcw, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { db, DATA_TABLES, type DataTable } from '@/db/db'
import { DASHBOARD_WIDGETS, type Settings } from '@/domain/schemas'
import { useApp } from '@/app/AppProvider'
import { Badge, Button, Card, CardHeader, PageHeader, Segmented } from '@/components/ui/primitives'
import { Field, Input, Select, Switch } from '@/components/ui/form'
import { Modal } from '@/components/ui/Modal'
import { useConfirm, useToast } from '@/components/feedback'
import { createSnapshot, deleteSnapshot, exportBundle, importBundle, markBackedUp, parseBundle, resetAllData, restoreSnapshot, toCSV, type ParsedBundle } from '@/services/backup'
import { loadSampleData } from '@/services/sample'
import { AppSection } from './AppSection'
import { SyncSection } from './SyncSection'
import { updateSettings } from '@/services/settings'
import { listProviders, getProvider } from '@/ai'
import { formatDateTime, today } from '@/lib/date'
import { downloadFile, errorMessage } from '@/lib/utils'

export const WIDGET_LABEL: Record<(typeof DASHBOARD_WIDGETS)[number], string> = {
  overview: "Today's Overview",
  mood: 'Mood Calendar',
  tasks: 'งานวันนี้',
  schedule: 'ตารางเวลาวันนี้',
  habits: 'Habit Check-in',
  goals: 'เป้าหมายที่กำลังทำ',
  health: 'สุขภาพและพลังงาน',
  weekly: 'สรุปความคืบหน้ารายสัปดาห์',
  insights: 'AI Insights',
  notes: 'Quick Notes',
  money: 'งบเดือนนี้',
}

const TABLE_LABEL: Record<DataTable, string> = {
  tasks: 'งาน',
  recurrences: 'งานประจำ',
  habits: 'นิสัย',
  habitLogs: 'การเช็กอินนิสัย',
  goals: 'เป้าหมาย',
  milestones: 'Milestones',
  goalLogs: 'บันทึกความคืบหน้าเป้าหมาย',
  healthLogs: 'บันทึกสุขภาพ',
  notes: 'โน้ต',
  weeklyReviews: 'Weekly reviews',
  aiInsights: 'AI insights',
  notificationState: 'สถานะการแจ้งเตือน',
  settings: 'การตั้งค่า',
  expenseCategories: 'หมวดรายจ่าย',
  expenses: 'รายจ่าย',
  incomes: 'รายรับ',
  recurringExpenses: 'รายจ่ายคงที่',
  selfCareItems: 'รูทีน Self-care',
  selfCareLogs: 'การเช็กอิน Self-care',
  workouts: 'การออกกำลังกาย',
  groceryItems: 'รายการซื้อของ',
  meals: 'แผนมื้ออาหาร',
  pages: 'สมุดโน้ต (Notebook)',
}

function Section({ id, title, description, icon, children }: { id?: string; title: string; description?: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-20">
      <CardHeader title={title} subtitle={description} icon={icon} />
      <div className="grid gap-4 px-5 pb-5">{children}</div>
    </Card>
  )
}

export function SettingsPage() {
  const { settings } = useApp()
  const toast = useToast()
  const save = (patch: Partial<Settings>, msg = 'บันทึกการตั้งค่าแล้ว') => updateSettings(patch).then(() => toast.success(msg), toast.error)

  useEffect(() => {
    const m = location.hash.match(/#(backup|app|sync)$/)
    if (m) document.getElementById(m[1])?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Settings" description="ปรับแต่งแอป จัดการข้อมูล และสำรองข้อมูล" />
      <div className="grid gap-4">
        <GeneralSection settings={settings} save={save} />
        <AppSection settings={settings} />
        <DashboardSection settings={settings} save={save} />
        <CategoriesSection settings={settings} save={save} />
        <SyncSection />
        <BackupSection />
        <AISection />
        <DangerSection />
      </div>
    </div>
  )
}

function GeneralSection({ settings, save }: { settings: Settings; save: (p: Partial<Settings>, m?: string) => void }) {
  const [name, setName] = useState(settings.userName)
  const zones = useMemo(() => {
    try {
      return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone')
    } catch {
      return ['UTC', 'Asia/Bangkok']
    }
  }, [])
  return (
    <Section title="ทั่วไป" icon={<Palette className="h-4 w-4" />}>
      <Field label="ชื่อที่ให้แสดงบน Dashboard">
        {(id) => (
          <div className="flex gap-2">
            <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="เช่น บอม" />
            <Button onClick={() => save({ userName: name })} disabled={name === settings.userName}>
              บันทึก
            </Button>
          </div>
        )}
      </Field>
      <Field label="ธีม">
        <Segmented
          value={settings.theme}
          onChange={(theme) => save({ theme }, 'เปลี่ยนธีมแล้ว')}
          options={[
            { value: 'dark', label: 'มืด' },
            { value: 'light', label: 'สว่าง' },
            { value: 'system', label: 'ตามระบบ' },
          ]}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Time zone" hint={`ใช้คำนวณ "วันนี้" และเวลาทั้งหมด · เวลาปัจจุบัน ${new Date().toLocaleTimeString('th-TH', { timeZone: settings.timeZone, hour: '2-digit', minute: '2-digit' })}`}>
          {(id) => (
            <Select id={id} value={settings.timeZone} onChange={(e) => save({ timeZone: e.target.value }, 'เปลี่ยน time zone แล้ว')}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="วันเริ่มต้นสัปดาห์">
          {(id) => (
            <Select id={id} value={settings.weekStartsOn} onChange={(e) => save({ weekStartsOn: Number(e.target.value) as 0 | 1 })}>
              <option value={1}>วันจันทร์</option>
              <option value={0}>วันอาทิตย์</option>
            </Select>
          )}
        </Field>
      </div>
    </Section>
  )
}

export function DashboardSection({ settings, save }: { settings: Settings; save: (p: Partial<Settings>, m?: string) => void }) {
  const move = (i: number, dir: -1 | 1) => {
    const next = [...settings.dashboard]
    const j = i + dir
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    save({ dashboard: next }, 'จัดลำดับแล้ว')
  }
  return (
    <Section id="dashboard" title="ปรับแต่ง Dashboard" description="เลือก widget ที่จะแสดงและจัดลำดับ" icon={<Sparkles className="h-4 w-4" />}>
      <ul className="divide-y divide-border rounded-xl border border-border">
        {settings.dashboard.map((w, i) => (
          <li key={w.id} className="flex items-center gap-3 px-3 py-2">
            <div className="flex-1">
              <Switch
                checked={w.visible}
                onChange={(visible) => save({ dashboard: settings.dashboard.map((x) => (x.id === w.id ? { ...x, visible } : x)) }, visible ? 'แสดง widget แล้ว' : 'ซ่อน widget แล้ว')}
                label={WIDGET_LABEL[w.id]}
              />
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`เลื่อน ${WIDGET_LABEL[w.id]} ขึ้น`}>
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => move(i, 1)} disabled={i === settings.dashboard.length - 1} aria-label={`เลื่อน ${WIDGET_LABEL[w.id]} ลง`}>
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => save({ dashboard: DASHBOARD_WIDGETS.map((id) => ({ id, visible: true })) }, 'รีเซ็ต Dashboard แล้ว')}>
        <RotateCcw className="h-3.5 w-3.5" /> คืนค่าเริ่มต้น
      </Button>
    </Section>
  )
}

function CategoriesSection({ settings, save }: { settings: Settings; save: (p: Partial<Settings>, m?: string) => void }) {
  const [v, setV] = useState('')
  const add = () => {
    const c = v.trim()
    if (!c || settings.taskCategories.includes(c)) return
    save({ taskCategories: [...settings.taskCategories, c] }, 'เพิ่มหมวดหมู่แล้ว')
    setV('')
  }
  return (
    <Section title="หมวดหมู่งาน" description="ใช้แบ่งกิจกรรมใน Planner" icon={<Database className="h-4 w-4" />}>
      <div className="flex flex-wrap gap-1.5">
        {settings.taskCategories.map((c) => (
          <span key={c} className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2 py-1 pr-1 pl-2.5 text-sm">
            {c}
            <button onClick={() => save({ taskCategories: settings.taskCategories.filter((x) => x !== c) }, 'ลบหมวดหมู่แล้ว')} className="rounded p-0.5 text-muted hover:text-danger" aria-label={`ลบหมวด ${c}`}>
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <Input value={v} onChange={(e) => setV(e.target.value)} placeholder="หมวดหมู่ใหม่" maxLength={40} aria-label="หมวดหมู่ใหม่" />
        <Button type="submit" disabled={!v.trim()}>
          <Plus className="h-4 w-4" /> เพิ่ม
        </Button>
      </form>
    </Section>
  )
}

function BackupSection() {
  const { settings } = useApp()
  const toast = useToast()
  const confirm = useConfirm()
  const fileRef = useRef<HTMLInputElement>(null)
  const [parsed, setParsed] = useState<{ name: string; p: ParsedBundle } | null>(null)
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')
  const [busy, setBusy] = useState(false)
  const [csvTable, setCsvTable] = useState<DataTable>('tasks')
  const snapshots = useLiveQuery(() => db.snapshots.orderBy('createdAt').reverse().toArray(), [])
  const [storage, setStorage] = useState<{ persisted: boolean; usage?: number; quota?: number } | null>(null)

  useEffect(() => {
    ;(async () => {
      const persisted = (await navigator.storage?.persisted?.()) ?? false
      const est = await navigator.storage?.estimate?.()
      setStorage({ persisted, usage: est?.usage, quota: est?.quota })
    })().catch(() => setStorage(null))
  }, [])

  async function doExport() {
    try {
      const bundle = await exportBundle()
      downloadFile(`life-os-backup-${today()}.json`, JSON.stringify(bundle, null, 2))
      await markBackedUp()
      toast.success('ดาวน์โหลดไฟล์สำรองแล้ว')
    } catch (e) {
      toast.error(e)
    }
  }

  async function doCSV() {
    try {
      const rows = (await db.table(csvTable).toArray()) as Record<string, unknown>[]
      if (!rows.length) return toast.info('ตารางนี้ยังไม่มีข้อมูล')
      downloadFile(`life-os-${csvTable}-${today()}.csv`, toCSV(rows), 'text/csv;charset=utf-8')
      toast.success(`Export ${TABLE_LABEL[csvTable]} เป็น CSV แล้ว`)
    } catch (e) {
      toast.error(e)
    }
  }

  async function onFile(f: File | undefined) {
    if (!f) return
    if (f.size > 50 * 1024 * 1024) return toast.error('ไฟล์ใหญ่เกิน 50MB')
    try {
      const text = await f.text()
      setParsed({ name: f.name, p: parseBundle(text) })
    } catch (e) {
      toast.error(`อ่านไฟล์ไม่ได้: ${errorMessage(e)}`)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function doImport() {
    if (!parsed) return
    if (mode === 'replace' && !(await confirm({ title: 'แทนที่ข้อมูลทั้งหมด?', message: 'ข้อมูลปัจจุบันทั้งหมดจะถูกแทนที่ด้วยไฟล์นี้ (ระบบจะสร้าง snapshot ไว้ก่อนอัตโนมัติ กู้คืนได้)', confirmLabel: 'แทนที่', danger: true }))) return
    setBusy(true)
    try {
      await importBundle(parsed.p, mode)
      toast.success('นำเข้าข้อมูลสำเร็จ')
      setParsed(null)
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(false)
    }
  }

  const fmtSize = (b?: number) => (b === undefined ? '–' : b < 1024 * 1024 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`)
  const reasonLabel = { auto: 'อัตโนมัติ', manual: 'สร้างเอง', 'before-import': 'ก่อนนำเข้า', 'before-reset': 'ก่อนล้างข้อมูล' }

  return (
    <Section id="backup" title="Backup · Export · Import" description="ข้อมูลเก็บในเบราว์เซอร์เครื่องนี้ ควร Export เก็บไว้เป็นระยะ" icon={<HardDrive className="h-4 w-4" />}>
      <div className="rounded-xl bg-surface-2 p-3 text-xs text-fg-2">
        สำรองล่าสุด: <b>{settings.lastBackupAt ? formatDateTime(settings.lastBackupAt) : 'ยังไม่เคย'}</b>
        {storage && (
          <>
            {' · '}พื้นที่ใช้ {fmtSize(storage.usage)}
            {' · '}
            {storage.persisted ? <Badge tone="success">Persistent storage</Badge> : <Badge tone="warning">เบราว์เซอร์อาจล้างข้อมูลเมื่อพื้นที่เต็ม</Badge>}
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={doExport}>
          <Download className="h-4 w-4" /> Export JSON (สำรองทั้งหมด)
        </Button>
        <Button onClick={() => fileRef.current?.click()}>
          <Upload className="h-4 w-4" /> Import JSON
        </Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} aria-label="เลือกไฟล์สำรอง" />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Export CSV (เปิดใน Excel ได้)">
          {(id) => (
            <Select id={id} value={csvTable} onChange={(e) => setCsvTable(e.target.value as DataTable)} className="w-56">
              {DATA_TABLES.filter((t) => t !== 'settings' && t !== 'notificationState' && t !== 'aiInsights').map((t) => (
                <option key={t} value={t}>
                  {TABLE_LABEL[t]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button onClick={doCSV}>
          <FileJson className="h-4 w-4" /> Export CSV
        </Button>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-sm font-semibold">Snapshots ในเครื่อง</h4>
          <Button
            size="sm"
            onClick={() =>
              createSnapshot('manual').then(
                () => toast.success('สร้าง snapshot แล้ว'),
                (e) => toast.error(e),
              )
            }
          >
            <Plus className="h-3.5 w-3.5" /> สร้าง snapshot
          </Button>
        </div>
        <p className="mb-2 text-xs text-muted">ระบบสร้างอัตโนมัติวันละครั้ง (เก็บ 7 วันล่าสุด) และก่อนนำเข้า/ล้างข้อมูลทุกครั้ง</p>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {snapshots?.length === 0 && <li className="p-3 text-xs text-muted">ยังไม่มี snapshot</li>}
          {snapshots?.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span className="flex-1">
                {formatDateTime(s.createdAt)} <Badge className="ml-1">{reasonLabel[s.reason]}</Badge>
                <span className="ml-2 text-xs text-muted">{fmtSize(s.sizeBytes)}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => downloadFile(`life-os-snapshot-${s.date}.json`, s.data)}>
                <Download className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  if (!(await confirm({ title: 'กู้คืน snapshot นี้?', message: `ข้อมูลปัจจุบันจะถูกแทนที่ด้วยข้อมูล ณ ${formatDateTime(s.createdAt)} (ระบบจะสร้าง snapshot ของข้อมูลปัจจุบันไว้ก่อน)`, confirmLabel: 'กู้คืน', danger: true }))) return
                  restoreSnapshot(s.id).then(() => toast.success('กู้คืนข้อมูลแล้ว'), toast.error)
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" /> กู้คืน
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="ลบ snapshot"
                onClick={async () => {
                  if (await confirm({ title: 'ลบ snapshot?', confirmLabel: 'ลบ', danger: true })) deleteSnapshot(s.id).catch(toast.error)
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      </div>

      <Modal
        open={!!parsed}
        onClose={() => setParsed(null)}
        title="นำเข้าข้อมูล"
        description={parsed?.name}
        footer={
          <>
            <Button variant="ghost" onClick={() => setParsed(null)}>
              ยกเลิก
            </Button>
            <Button variant="primary" onClick={doImport} disabled={!parsed?.p.report.ok} loading={busy}>
              นำเข้า
            </Button>
          </>
        }
      >
        {parsed && (
          <div className="grid gap-4 text-sm">
            {parsed.p.report.ok ? (
              <>
                <div className="rounded-lg bg-success-soft p-3 text-success">✓ ไฟล์ถูกต้อง ตรวจสอบข้อมูลครบทุกแถวแล้ว</div>
                <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  {Object.entries(parsed.p.report.counts)
                    .filter(([, n]) => n)
                    .map(([t, n]) => (
                      <li key={t} className="flex justify-between">
                        <span className="text-muted">{TABLE_LABEL[t as DataTable]}</span>
                        <b className="tabular-nums">{n}</b>
                      </li>
                    ))}
                </ul>
                <Field label="วิธีนำเข้า">
                  <Segmented
                    value={mode}
                    onChange={setMode}
                    options={[
                      { value: 'merge', label: 'รวมกับข้อมูลเดิม' },
                      { value: 'replace', label: 'แทนที่ทั้งหมด' },
                    ]}
                  />
                </Field>
                <p className="text-xs text-muted">
                  {mode === 'merge' ? 'ข้อมูลที่ id ซ้ำกัน ระบบจะเก็บเวอร์ชันที่แก้ไขล่าสุด' : 'ข้อมูลปัจจุบันจะถูกลบและแทนที่ด้วยไฟล์นี้'} · สร้าง snapshot ก่อนนำเข้าเสมอ
                </p>
              </>
            ) : (
              <div className="rounded-lg bg-danger-soft p-3 text-danger">
                <p className="font-medium">ไม่สามารถนำเข้าไฟล์นี้ได้</p>
                <ul className="mt-1 list-disc pl-5 text-xs">
                  {parsed.p.report.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>
    </Section>
  )
}

function AISection() {
  const p = getProvider()
  return (
    <Section title="AI (เตรียมพร้อมเชื่อมต่อ)" description="สถาปัตยกรรมรองรับ AI provider ภายนอกในอนาคต" icon={<Sparkles className="h-4 w-4" />}>
      <div className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
        <div>
          <div className="font-medium">{p.name}</div>
          <div className="text-xs text-muted">วิเคราะห์ด้วยกฎในเครื่อง · ไม่มีข้อมูลออกจากอุปกรณ์</div>
        </div>
        <Badge tone="success">ใช้งานอยู่</Badge>
      </div>
      <p className="text-xs text-muted">
        ความสามารถ: Life Coach insights · วิเคราะห์พฤติกรรม · จัดลำดับงานอัจฉริยะ · แนะนำตารางเวลา · สรุปผลรายสัปดาห์ — provider ที่ลงทะเบียน: {listProviders().length} ตัว (ดู <code>src/ai/README.md</code> สำหรับการเชื่อม LLM)
      </p>
    </Section>
  )
}

function DangerSection() {
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState<string | null>(null)
  return (
    <Section title="ข้อมูล" description="ข้อมูลตัวอย่าง และการล้างข้อมูล" icon={<Database className="h-4 w-4" />}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
        <div className="text-sm">
          <div className="font-medium">โหลดข้อมูลตัวอย่าง</div>
          <div className="text-xs text-muted">เพิ่มงาน นิสัย เป้าหมาย สุขภาพ และโน้ตตัวอย่าง เพื่อทดลองใช้งาน</div>
        </div>
        <Button
          loading={busy === 'sample'}
          onClick={async () => {
            if (!(await confirm({ title: 'เพิ่มข้อมูลตัวอย่าง?', message: 'ข้อมูลตัวอย่างจะถูกเพิ่มรวมกับข้อมูลที่มีอยู่ (ลบภายหลังได้ด้วย "ล้างข้อมูลทั้งหมด")', confirmLabel: 'เพิ่ม' }))) return
            setBusy('sample')
            try {
              await loadSampleData()
              toast.success('เพิ่มข้อมูลตัวอย่างแล้ว')
            } catch (e) {
              toast.error(e)
            } finally {
              setBusy(null)
            }
          }}
        >
          <Sparkles className="h-4 w-4" /> โหลดตัวอย่าง
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/40 p-3">
        <div className="text-sm">
          <div className="font-medium text-danger">ล้างข้อมูลทั้งหมด</div>
          <div className="text-xs text-muted">ลบงาน นิสัย เป้าหมาย สุขภาพ โน้ต และรีวิวทั้งหมด (การตั้งค่ายังอยู่ · มี snapshot ให้กู้คืน)</div>
        </div>
        <Button
          variant="danger"
          loading={busy === 'reset'}
          onClick={async () => {
            if (!(await confirm({ title: 'ล้างข้อมูลทั้งหมด?', message: 'ข้อมูลทั้งหมดจะถูกลบ ระบบจะสร้าง snapshot ไว้ก่อน คุณสามารถกู้คืนได้จากส่วน Snapshots', confirmLabel: 'ล้างข้อมูล', danger: true }))) return
            setBusy('reset')
            try {
              await resetAllData()
              toast.success('ล้างข้อมูลแล้ว')
            } catch (e) {
              toast.error(e)
            } finally {
              setBusy(null)
            }
          }}
        >
          <Trash2 className="h-4 w-4" /> ล้างข้อมูล
        </Button>
      </div>
    </Section>
  )
}
