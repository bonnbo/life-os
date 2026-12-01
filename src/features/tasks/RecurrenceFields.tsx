import type { RecurrenceFreq } from '@/domain/schemas'
import { Field, Input, Select } from '@/components/ui/form'
import { dayOfWeek, isLocalDate, weekdayShort } from '@/lib/date'
import { describeRecurrence } from '@/lib/recurrence'
import { cn } from '@/lib/utils'

export interface RepeatValue {
  freq: RecurrenceFreq | 'none'
  interval: number
  weekDays: number[]
  endDate: string
}

export function defaultRepeat(startDate: string): RepeatValue {
  return { freq: 'none', interval: 1, weekDays: isLocalDate(startDate) ? [dayOfWeek(startDate)] : [1], endDate: '' }
}

export function RecurrenceFields({
  value,
  onChange,
  startDate,
  errors = {},
  allowNone = true,
}: {
  value: RepeatValue
  onChange: (v: RepeatValue) => void
  startDate: string
  errors?: Record<string, string>
  allowNone?: boolean
}) {
  const set = (p: Partial<RepeatValue>) => onChange({ ...value, ...p })
  const unit = value.freq === 'daily' ? 'วัน' : value.freq === 'weekly' ? 'สัปดาห์' : 'เดือน'
  const order = [1, 2, 3, 4, 5, 6, 0]
  return (
    <div className="grid gap-3 rounded-xl border border-border bg-surface-2/40 p-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
        <Field label="ทำซ้ำ">
          {(id) => (
            <Select
              id={id}
              value={value.freq}
              onChange={(e) => {
                const freq = e.target.value as RepeatValue['freq']
                set({ freq, weekDays: freq === 'weekly' && !value.weekDays.length && isLocalDate(startDate) ? [dayOfWeek(startDate)] : value.weekDays })
              }}
            >
              {allowNone && <option value="none">ไม่ทำซ้ำ</option>}
              <option value="daily">ทุกวัน</option>
              <option value="weekdays">วันจันทร์–ศุกร์</option>
              <option value="weekly">รายสัปดาห์</option>
              <option value="monthly">รายเดือน</option>
            </Select>
          )}
        </Field>
        {(value.freq === 'daily' || value.freq === 'weekly' || value.freq === 'monthly') && (
          <Field label="ทุกๆ" error={errors.interval}>
            {(id) => (
              <div className="flex items-center gap-2">
                <Input id={id} type="number" min={1} max={52} value={value.interval} onChange={(e) => set({ interval: Math.max(1, Number(e.target.value) || 1) })} className="w-20" />
                <span className="text-sm text-muted">{unit}</span>
              </div>
            )}
          </Field>
        )}
      </div>
      {value.freq === 'weekly' && (
        <Field label="วัน" error={errors.weekDays}>
          <div className="flex gap-1">
            {order.map((d) => (
              <button
                type="button"
                key={d}
                aria-pressed={value.weekDays.includes(d)}
                onClick={() => set({ weekDays: value.weekDays.includes(d) ? value.weekDays.filter((x) => x !== d) : [...value.weekDays, d].sort() })}
                className={cn('h-8 flex-1 rounded-md border text-xs font-medium', value.weekDays.includes(d) ? 'border-accent bg-accent text-accent-fg' : 'border-border text-muted hover:bg-surface-2')}
              >
                {weekdayShort(d)}
              </button>
            ))}
          </div>
        </Field>
      )}
      {value.freq !== 'none' && (
        <>
          <Field label="สิ้นสุด (ไม่บังคับ)" error={errors.endDate}>
            {(id) => <Input id={id} type="date" value={value.endDate} min={startDate} onChange={(e) => set({ endDate: e.target.value })} className="sm:max-w-[200px]" />}
          </Field>
          {isLocalDate(startDate) && (
            <p className="text-xs text-muted">
              🔁 {describeRecurrence({ ...value, freq: value.freq, startDate, endDate: value.endDate || null })} — ระบบสร้างงานล่วงหน้า 30 วันให้อัตโนมัติ
            </p>
          )}
        </>
      )}
    </div>
  )
}
