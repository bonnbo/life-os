/**
 * Pure recurrence math – which calendar days a rule occurs on.
 */
import type { Recurrence, RecurrenceFreq } from '@/domain/schemas'
import { daysInMonth, dayOfWeek, diffDays, eachDay, maxDate, minDate, startOfWeek, weekdayShort, type LocalDate } from './date'

type Rule = Pick<Recurrence, 'freq' | 'interval' | 'weekDays' | 'startDate' | 'endDate' | 'exceptions'>

function monthsBetween(a: LocalDate, b: LocalDate) {
  const [ya, ma] = a.split('-').map(Number)
  const [yb, mb] = b.split('-').map(Number)
  return (yb - ya) * 12 + (mb - ma)
}

/** Does the rule produce an occurrence on day `d`? (ignores exceptions) */
export function occursOn(r: Rule, d: LocalDate): boolean {
  if (d < r.startDate) return false
  if (r.endDate && d > r.endDate) return false
  const interval = Math.max(1, r.interval)
  switch (r.freq) {
    case 'daily':
      return diffDays(r.startDate, d) % interval === 0
    case 'weekdays': {
      const dow = dayOfWeek(d)
      return dow >= 1 && dow <= 5
    }
    case 'weekly': {
      if (!r.weekDays.includes(dayOfWeek(d))) return false
      const weeks = diffDays(startOfWeek(r.startDate, 1), startOfWeek(d, 1)) / 7
      return weeks % interval === 0
    }
    case 'monthly': {
      const months = monthsBetween(r.startDate, d)
      if (months % interval !== 0) return false
      // same day-of-month; clamp to the last day for short months (e.g. 31 → 30/28)
      const want = Math.min(Number(r.startDate.slice(8)), daysInMonth(d))
      return Number(d.slice(8)) === want
    }
  }
}

/** Occurrence dates within [from, to], excluding deleted ones. */
export function occurrencesBetween(r: Rule, from: LocalDate, to: LocalDate): LocalDate[] {
  const start = maxDate(from, r.startDate)
  const end = r.endDate ? minDate(to, r.endDate) : to
  if (start > end) return []
  const skip = new Set(r.exceptions)
  return eachDay(start, end).filter((d) => !skip.has(d) && occursOn(r, d))
}

/** Next occurrence on/after `from` (searches up to ~2 years). */
export function nextOccurrence(r: Rule, from: LocalDate): LocalDate | null {
  return occurrencesBetween(r, from, addYears(from, 2))[0] ?? null
}

function addYears(d: LocalDate, n: number) {
  return `${Number(d.slice(0, 4)) + n}${d.slice(4)}`.replace(/-02-29$/, '-02-28')
}

const FREQ_UNIT: Record<RecurrenceFreq, string> = { daily: 'วัน', weekdays: 'วันทำงาน', weekly: 'สัปดาห์', monthly: 'เดือน' }

/** Thai human description, e.g. "ทุก 2 สัปดาห์ · จ. พ. ศ." */
export function describeRecurrence(r: Pick<Recurrence, 'freq' | 'interval' | 'weekDays' | 'startDate' | 'endDate'>): string {
  const n = Math.max(1, r.interval)
  let s: string
  switch (r.freq) {
    case 'weekdays':
      s = 'ทุกวันจันทร์–ศุกร์'
      break
    case 'weekly':
      s = `${n === 1 ? 'ทุกสัปดาห์' : `ทุก ${n} สัปดาห์`} · ${[1, 2, 3, 4, 5, 6, 0].filter((d) => r.weekDays.includes(d)).map(weekdayShort).join(' ')}`
      break
    case 'monthly':
      s = `${n === 1 ? 'ทุกเดือน' : `ทุก ${n} เดือน`} วันที่ ${Number(r.startDate.slice(8))}`
      break
    default:
      s = n === 1 ? 'ทุกวัน' : `ทุก ${n} ${FREQ_UNIT.daily}`
  }
  return s
}
