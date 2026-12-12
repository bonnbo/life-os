import { useEffect, useState } from 'react'
import { Cloud, CloudOff, RefreshCw } from 'lucide-react'
import { Badge, Button, Card, CardHeader } from '@/components/ui/primitives'
import { Field, Input } from '@/components/ui/form'
import { useConfirm, useToast } from '@/components/feedback'
import { formatDateTime } from '@/lib/date'
import { errorMessage } from '@/lib/utils'
import { getClientId, hasBuiltInClientId, preloadGoogle, setClientId } from '@/sync/google'
import { connect, disconnect, syncNow, useSync } from '@/sync/sync'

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
