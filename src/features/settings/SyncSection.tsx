import { useEffect, useState } from 'react'
import { Cloud, CloudOff, Copy, ExternalLink, Inbox, RefreshCw } from 'lucide-react'
import { Badge, Button, Card, CardHeader } from '@/components/ui/primitives'
import { Field, Input } from '@/components/ui/form'
import { useConfirm, useToast } from '@/components/feedback'
import { formatDateTime } from '@/lib/date'
import { errorMessage } from '@/lib/utils'
import { getClientId, hasBuiltInClientId, preloadGoogle, setClientId } from '@/sync/google'
import { connect, createInbox, disconnect, syncNow, useSync } from '@/sync/sync'
import { sheetUrl } from '@/sync/inbox'

const STATUS: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' | 'accent' }> = {
  idle: { label: 'เชื่อมต่อแล้ว', tone: 'success' },
  syncing: { label: 'กำลังซิงค์…', tone: 'accent' },
  'needs-auth': { label: 'แตะ "ซิงค์ตอนนี้" เพื่อต่ออายุสิทธิ์', tone: 'warning' },
  error: { label: 'ซิงค์ไม่สำเร็จ', tone: 'danger' },
  off: { label: 'ยังไม่ได้เชื่อมต่อ', tone: 'neutral' },
}

export function SyncSection() {
  const sync = useSync()
  const toast = useToast()
  const confirm = useConfirm()
  const [clientId, setId] = useState(getClientId())
  const [showAdvanced, setShowAdvanced] = useState(!hasBuiltInClientId() && !getClientId())
  const ready = !!getClientId()
  const busy = sync.status === 'syncing'

  useEffect(() => preloadGoogle(), [clientId])

  const doConnect = () =>
    connect().then(
      () => toast.success('เชื่อม Google Drive แล้ว ข้อมูลเครื่องนี้ซิงค์เรียบร้อย'),
      (e) => toast.error(errorMessage(e)),
    )
  const doSync = () =>
    syncNow({ force: true }).then(
      () => toast.success('ซิงค์แล้ว'),
      (e) => toast.error(errorMessage(e)),
    )
  const doDisconnect = async () => {
    const ok = await confirm({
      title: 'เลิกเชื่อมต่อ Google Drive?',
      message: 'ข้อมูลในเครื่องนี้และใน Drive ยังอยู่ครบ แค่หยุดซิงค์เครื่องนี้',
      confirmLabel: 'เลิกเชื่อมต่อ',
    })
    if (ok) await disconnect().then(() => toast.success('เลิกเชื่อมต่อแล้ว'))
  }
  const saveId = () => {
    setClientId(clientId)
    setId(getClientId())
    toast.success('บันทึก Client ID แล้ว')
  }

  const st = STATUS[sync.enabled ? sync.status : 'off']
  return (
    <Card id="sync" className="scroll-mt-20">
      <CardHeader title="ซิงค์ข้อมูลระหว่างเครื่อง" subtitle="ผ่าน Google Drive ของคุณเอง (โฟลเดอร์ซ่อนของแอป)" icon={<Cloud className="h-4 w-4" />} />
      <div className="grid gap-4 px-5 pb-5">
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-3 text-xs text-fg-2">
          <Badge tone={st.tone}>{st.label}</Badge>
          {sync.enabled && <span>ซิงค์ล่าสุด: <b>{sync.lastSyncAt ? formatDateTime(sync.lastSyncAt) : '–'}</b></span>}
          {sync.error && <span className="w-full text-danger">{sync.error}</span>}
        </div>

        {sync.enabled ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={doSync} loading={busy}>
              <RefreshCw className="h-4 w-4" /> ซิงค์ตอนนี้
            </Button>
            <Button onClick={doDisconnect} disabled={busy}>
              <CloudOff className="h-4 w-4" /> เลิกเชื่อมต่อ
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={doConnect} loading={busy} disabled={!ready}>
              <Cloud className="h-4 w-4" /> เชื่อมต่อ Google Drive
            </Button>
            {!ready && <span className="text-xs text-muted">ต้องใส่ Google Client ID ก่อน (ด้านล่าง)</span>}
          </div>
        )}

        {sync.enabled && <InboxBlock />}

        <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
          <li>เชื่อมต่อแบบเดียวกันทั้งคอมและมือถือ (ใช้บัญชี Google เดียวกัน) แล้วข้อมูลจะรวมกันอัตโนมัติ</li>
          <li>ซิงค์เองเมื่อแก้ข้อมูล เมื่อกลับมาเปิดแอป และทุก ๆ 3 นาที · ถ้าแก้รายการเดียวกันสองเครื่อง จะยึดอันที่แก้ล่าสุด</li>
          <li>สิทธิ์ Google อยู่ได้ราว 1 ชั่วโมง หลังจากนั้นแตะไอคอนเมฆด้านบน (หรือ "ซิงค์ตอนนี้") ครั้งเดียวเพื่อต่ออายุ</li>
          <li>แอปเห็นเฉพาะไฟล์ของตัวเองในโฟลเดอร์ซ่อน ไม่เห็นไฟล์อื่นใน Drive · การตั้งค่า (ธีม ฯลฯ) แยกตามเครื่อง</li>
        </ul>

        <button className="w-fit text-xs text-muted underline-offset-2 hover:underline" onClick={() => setShowAdvanced((v) => !v)}>
          {showAdvanced ? 'ซ่อนการตั้งค่าขั้นสูง' : 'ตั้งค่าขั้นสูง (Google Client ID)'}
        </button>
        {showAdvanced && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Google OAuth Client ID" className="min-w-0 flex-1" hint={hasBuiltInClientId() ? 'เว้นว่างเพื่อใช้ค่าที่ติดมากับแอป' : 'สร้างได้ที่ Google Cloud Console → Credentials'}>
              {(id) => <Input id={id} value={clientId} onChange={(e) => setId(e.target.value)} placeholder="xxxxxxxx.apps.googleusercontent.com" spellCheck={false} />}
            </Field>
            <Button onClick={saveId}>บันทึก</Button>
          </div>
        )}
      </div>
    </Card>
  )
}

const CLAUDE_PROMPT = (url: string) => `เวลาผมสั่งเพิ่มงาน รายจ่าย โน้ต ไอเดีย ออกกำลังกาย หรือของที่ต้องซื้อ ให้เพิ่มเป็นแถวใหม่ในแท็บ "Inbox" ของ Google Sheet "Life OS Inbox" (${url})
คอลัมน์: A ประเภท (งาน | รายจ่าย | โน้ต | ไอเดีย | ออกกำลังกาย | ซื้อของ | อารมณ์) · B รายการ · C วันที่ (YYYY-MM-DD, ว่างได้) · D เวลา (HH:mm) · E จำนวน (บาท / นาที / จำนวนของ) · F หมวด · G ความสำคัญ (สูง/กลาง/ต่ำ) หรือวิธีจ่าย หรือความหนัก · H หมายเหตุ · อารมณ์: B = 1–5 หรืออีโมจิ 😫😔😐🙂🤩 หรือคำว่า แย่มาก/ไม่ค่อยดี/เฉยๆ/ดี/ดีมาก, H = เหตุผลสั้น ๆ
ห้ามแก้คอลัมน์ I (สถานะ) และห้ามแก้หรือลบแถวเดิม ดูรายละเอียดเพิ่มได้ในแท็บ "วิธีใช้"`

function InboxBlock() {
  const sync = useSync()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const make = () => {
    setBusy(true)
    createInbox()
      .then(() => toast.success('สร้าง Life OS Inbox แล้ว'), (e) => toast.error(errorMessage(e)))
      .finally(() => setBusy(false))
  }
  const copyPrompt = () =>
    navigator.clipboard.writeText(CLAUDE_PROMPT(sheetUrl(sync.inboxSheetId!))).then(
      () => toast.success('คัดลอกคำสั่งสำหรับ Claude แล้ว'),
      () => toast.error('คัดลอกไม่ได้'),
    )
  return (
    <div className="grid gap-3 rounded-2xl border border-border p-4">
      <div className="flex items-start gap-3">
        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2">
          <Inbox className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-medium">กล่องรับงานจาก Claude (Google Sheet)</div>
          <p className="text-xs text-muted">ให้ Claude (เช่น Cowork) หรือตัวคุณเองเพิ่มแถวในชีต แล้วแอปจะดึงเข้าเป็นงาน / รายจ่าย / โน้ต / ออกกำลังกาย / ซื้อของ / อารมณ์ ให้อัตโนมัติตอนซิงค์</p>
        </div>
      </div>
      {sync.inboxSheetId ? (
        <>
          <div className="flex flex-wrap gap-2">
            <a href={sheetUrl(sync.inboxSheetId)} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface px-3 text-sm hover:border-border-strong">
              <ExternalLink className="h-4 w-4" /> เปิด Life OS Inbox
            </a>
            <Button onClick={copyPrompt}>
              <Copy className="h-4 w-4" /> คัดลอกคำสั่งสำหรับ Claude
            </Button>
          </div>
          <div className="text-xs text-fg-2">
            {sync.inboxLast ? (
              <>
                ตรวจล่าสุด {formatDateTime(sync.inboxLast.at)} · นำเข้า <b>{sync.inboxLast.imported}</b> รายการ
                {sync.inboxLast.failed > 0 && <span className="text-danger"> · มีปัญหา {sync.inboxLast.failed} แถว (ดูคอลัมน์สถานะในชีต)</span>}
              </>
            ) : (
              'ยังไม่มีรายการใหม่'
            )}
          </div>
        </>
      ) : (
        <div>
          <Button onClick={make} loading={busy}>
            <Inbox className="h-4 w-4" /> สร้าง Life OS Inbox ใน Google Drive
          </Button>
        </div>
      )}
      {sync.inboxError && <div className="text-xs text-danger">{sync.inboxError}</div>}
    </div>
  )
}
