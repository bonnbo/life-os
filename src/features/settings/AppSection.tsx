import { useState } from 'react'
import { Bell, BellOff, Download, Smartphone, WifiOff } from 'lucide-react'
import type { Settings } from '@/domain/schemas'
import { Badge, Button, Card, CardHeader } from '@/components/ui/primitives'
import { Field, Input, Select, Switch } from '@/components/ui/form'
import { useToast } from '@/components/feedback'
import { notificationPermission, requestNotificationPermission, showDeviceNotification } from '@/features/notifications/deviceReminders'
import { promptInstall, usePwa } from '@/pwa/pwa'
import { updateSettings } from '@/services/settings'

type Prefs = Settings['deviceNotifications']

/** Install as app + device notification preferences. */
export function AppSection({ settings }: { settings: Settings }) {
  const toast = useToast()
  const pwa = usePwa()
  const [perm, setPerm] = useState(notificationPermission())
  const prefs = settings.deviceNotifications
  const save = (patch: Partial<Prefs>, msg = 'บันทึกการแจ้งเตือนแล้ว') =>
    updateSettings({ deviceNotifications: { ...prefs, ...patch } }).then(() => toast.success(msg), toast.error)

  async function toggle(enabled: boolean) {
    if (!enabled) return save({ enabled: false }, 'ปิดการแจ้งเตือนบนอุปกรณ์แล้ว')
    const p = await requestNotificationPermission()
    setPerm(p)
    if (p !== 'granted') {
      toast.error(p === 'unsupported' ? 'เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน' : 'ไม่ได้รับอนุญาต — เปิดสิทธิ์การแจ้งเตือนของเว็บนี้ในการตั้งค่าเบราว์เซอร์')
      return
    }
    save({ enabled: true }, 'เปิดการแจ้งเตือนบนอุปกรณ์แล้ว')
  }

  const timeField = (label: string, key: 'morningBriefing' | 'habitReminder' | 'healthReminder', hint: string) => (
    <Field label={label} hint={hint}>
      {(id) => (
        <div className="flex items-center gap-2">
          <Input
            id={id}
            type="time"
            value={prefs[key] ?? ''}
            disabled={!prefs.enabled}
            onChange={(e) => e.target.value && save({ [key]: e.target.value })}
            className="w-32"
          />
          <Button variant="ghost" size="sm" disabled={!prefs.enabled} onClick={() => save({ [key]: prefs[key] ? null : key === 'morningBriefing' ? '08:00' : key === 'habitReminder' ? '20:00' : '21:00' })}>
            {prefs[key] ? 'ปิด' : 'เปิด'}
          </Button>
        </div>
      )}
    </Field>
  )

  return (
    <Card id="app" className="scroll-mt-20">
      <CardHeader title="แอปและการแจ้งเตือน" subtitle="ติดตั้งลงเครื่อง ใช้งานออฟไลน์ และรับแจ้งเตือน" icon={<Smartphone className="h-4 w-4" />} />
      <div className="grid gap-4 px-5 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
          <div className="text-sm">
            <div className="flex items-center gap-2 font-medium">
              ติดตั้งเป็นแอป
              {pwa.installed ? <Badge tone="success">ติดตั้งแล้ว</Badge> : null}
            </div>
            <div className="text-xs text-muted">เปิดจากหน้าจอหลักได้เหมือนแอปทั่วไป ทำงานได้แม้ไม่มีอินเทอร์เน็ต</div>
          </div>
          {pwa.canInstall ? (
            <Button variant="primary" onClick={() => promptInstall().then((ok) => ok && toast.success('ติดตั้งแอปแล้ว'))}>
              <Download className="h-4 w-4" /> ติดตั้งแอป
            </Button>
          ) : !pwa.installed ? (
            <span className="max-w-xs text-xs text-muted">iPhone: กดปุ่มแชร์ → “เพิ่มไปยังหน้าจอโฮม” · Chrome/Edge: ไอคอนติดตั้งในแถบที่อยู่</span>
          ) : null}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted">
          <WifiOff className="h-3.5 w-3.5" />
          {pwa.offlineReady || pwa.installed ? 'พร้อมใช้งานออฟไลน์แล้ว' : pwa.swSupported ? 'ใช้งานออฟไลน์ได้หลังเปิดแอปครั้งแรกจากเวอร์ชันที่ deploy แล้ว' : 'เบราว์เซอร์นี้ไม่รองรับโหมดออฟไลน์'}
        </div>

        <div className="rounded-xl border border-border p-3">
          <Switch
            checked={prefs.enabled && perm === 'granted'}
            onChange={toggle}
            label={
              <span className="inline-flex items-center gap-2">
                {prefs.enabled && perm === 'granted' ? <Bell className="h-4 w-4 text-accent" /> : <BellOff className="h-4 w-4 text-muted" />}
                แจ้งเตือนบนอุปกรณ์
              </span>
            }
            description={perm === 'denied' ? 'เบราว์เซอร์บล็อกการแจ้งเตือนไว้ — เปิดสิทธิ์ในการตั้งค่าเว็บไซต์ก่อน' : 'แจ้งเตือนระบบ (มีเสียง/ป๊อปอัป) แม้กำลังใช้แอปอื่นอยู่'}
          />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="เตือนก่อนเริ่มงานที่กำหนดเวลา">
              {(id) => (
                <Select id={id} value={prefs.taskLeadMinutes} disabled={!prefs.enabled} onChange={(e) => save({ taskLeadMinutes: Number(e.target.value) })}>
                  {[0, 5, 10, 15, 30, 60].map((m) => (
                    <option key={m} value={m}>
                      {m === 0 ? 'ตรงเวลา' : `ก่อน ${m} นาที`}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {timeField('สรุปงานตอนเช้า', 'morningBriefing', 'จำนวนงาน งานสำคัญ และงานแรกของวัน')}
            {timeField('เตือนนิสัยที่ยังไม่ได้ทำ', 'habitReminder', 'เตือนเฉพาะเมื่อยังทำไม่ครบ')}
            {timeField('เตือนเช็กอินสุขภาพ', 'healthReminder', 'เตือนเฉพาะเมื่อยังไม่ได้บันทึก')}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              size="sm"
              disabled={!prefs.enabled || perm !== 'granted'}
              onClick={() => showDeviceNotification({ id: `test-${Date.now()}`, title: 'ทดสอบการแจ้งเตือน ✅', body: 'การแจ้งเตือนของ Life OS ทำงานปกติ', url: './#/settings' }).catch(toast.error)}
            >
              ส่งแจ้งเตือนทดสอบ
            </Button>
            <p className="text-[11px] text-muted">ทำงานขณะเปิดแอปไว้ (รวมถึงย่อหน้าต่างหรือเปิดแท็บอื่น) · ถ้าปิดแอปสนิทจะยังไม่แจ้งเตือน</p>
          </div>
        </div>
      </div>
    </Card>
  )
}
