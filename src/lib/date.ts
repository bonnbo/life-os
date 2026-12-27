/**
 * Date helpers.
 *
 * Convention used across the app:
 *  - "LocalDate"  = calendar day string `YYYY-MM-DD` in the user's configured time zone.
 *  - Timestamps   = ISO-8601 UTC strings (`new Date().toISOString()`).
 *
 * Calendar math on LocalDate strings is done in UTC so DST never shifts a day.
 */

export type LocalDate = string

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

let currentTimeZone: string = defaultTimeZone()

export function defaultTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export function setTimeZone(tz: string) {
  currentTimeZone = isValidTimeZone(tz) ? tz : defaultTimeZone()
}

export function getTimeZone() {
  return currentTimeZone
}

export function isLocalDate(s: unknown): s is LocalDate {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false
  const d = parse(s)
  return toLocalDate(d) === s
}

/** Calendar day of an instant in the given time zone. */
export function dateInZone(instant: Date, tz: string = currentTimeZone): LocalDate {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant)
}

export function today(tz: string = currentTimeZone): LocalDate {
  return dateInZone(new Date(), tz)
}

/** Current wall-clock time `HH:mm` in the given time zone. */
export function nowTime(tz: string = currentTimeZone): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const h = parts.find((p) => p.type === 'hour')?.value ?? '00'
  const m = parts.find((p) => p.type === 'minute')?.value ?? '00'
  return `${h}:${m}`
}

function parse(d: LocalDate): Date {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day))
}

function toLocalDate(d: Date): LocalDate {
  return d.toISOString().slice(0, 10)
}

export function addDays(d: LocalDate, n: number): LocalDate {
  const x = parse(d)
  x.setUTCDate(x.getUTCDate() + n)
  return toLocalDate(x)
}

export function addMonths(d: LocalDate, n: number): LocalDate {
  const x = parse(d)
  const day = x.getUTCDate()
  x.setUTCDate(1)
  x.setUTCMonth(x.getUTCMonth() + n)
  const dim = daysInMonth(toLocalDate(x))
  x.setUTCDate(Math.min(day, dim))
  return toLocalDate(x)
}

/** b - a in whole days. */
export function diffDays(a: LocalDate, b: LocalDate): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000)
}

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(d: LocalDate): number {
  return parse(d).getUTCDay()
}

export function startOfWeek(d: LocalDate, weekStartsOn: 0 | 1 = 1): LocalDate {
  const dow = dayOfWeek(d)
  const delta = (dow - weekStartsOn + 7) % 7
  return addDays(d, -delta)
}

export function endOfWeek(d: LocalDate, weekStartsOn: 0 | 1 = 1): LocalDate {
  return addDays(startOfWeek(d, weekStartsOn), 6)
}

export function startOfMonth(d: LocalDate): LocalDate {
  return d.slice(0, 8) + '01'
}

export function daysInMonth(d: LocalDate): number {
  const [y, m] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function endOfMonth(d: LocalDate): LocalDate {
  return d.slice(0, 8) + String(daysInMonth(d)).padStart(2, '0')
}

/** Inclusive range of days. */
export function eachDay(from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = []
  const n = diffDays(from, to)
  for (let i = 0; i <= n; i++) out.push(addDays(from, i))
  return out
}

export function minDate(a: LocalDate, b: LocalDate) {
  return a < b ? a : b
}
export function maxDate(a: LocalDate, b: LocalDate) {
  return a > b ? a : b
}

/* ---------- formatting (Thai locale, Buddhist era off for clarity) ---------- */

const fmtCache = new Map<string, Intl.DateTimeFormat>()
function fmt(opts: Intl.DateTimeFormatOptions, locale = 'th-TH-u-ca-gregory') {
  const key = locale + JSON.stringify(opts)
  let f = fmtCache.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' })
    fmtCache.set(key, f)
  }
  return f
}

export function formatDate(d: LocalDate, style: 'short' | 'medium' | 'long' | 'weekday' = 'medium') {
  if (!isLocalDate(d)) return ''
  const x = parse(d)
  switch (style) {
    case 'short':
      return fmt({ day: 'numeric', month: 'short' }).format(x)
    case 'long':
      return fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(x)
    case 'weekday':
      return fmt({ weekday: 'short' }).format(x)
    default:
      return fmt({ day: 'numeric', month: 'short', year: 'numeric' }).format(x)
  }
}

/** Full weekday name, e.g. "วันเสาร์". */
export function weekdayLong(d: LocalDate) {
  return isLocalDate(d) ? fmt({ weekday: 'long' }).format(parse(d)) : ''
}

export function formatMonth(d: LocalDate) {
  return fmt({ month: 'long', year: 'numeric' }).format(parse(d))
}

export function weekdayShort(dow: number) {
  // 2023-01-01 is a Sunday
  return formatDate(addDays('2023-01-01', dow), 'weekday')
}

/** Human-friendly relative label: วันนี้ / พรุ่งนี้ / เมื่อวาน / date. */
export function relativeDay(d: LocalDate, ref: LocalDate = today()): string {
  const n = diffDays(ref, d)
  if (n === 0) return 'วันนี้'
  if (n === 1) return 'พรุ่งนี้'
  if (n === -1) return 'เมื่อวาน'
  return formatDate(d, Math.abs(n) < 180 ? 'short' : 'medium')
}

export function formatDateTime(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
    timeZone: currentTimeZone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function nowISO() {
  return new Date().toISOString()
}

/** "เมื่อกี้" · "2 นาทีก่อน" · "3 ชม.ก่อน" · "เมื่อวาน" */
export function agoText(iso: string | null, now = Date.now()): string {
  if (!iso) return 'ยังไม่เคยซิงค์'
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (s < 45) return 'เมื่อกี้'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} นาทีก่อน`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} ชม.ก่อน`
  const d = Math.round(h / 24)
  return d === 1 ? 'เมื่อวาน' : `${d} วันก่อน`
}
