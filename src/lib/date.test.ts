import { describe, expect, it } from 'vitest'
import { addDays, addMonths, dateInZone, dayOfWeek, diffDays, eachDay, endOfMonth, isLocalDate, startOfWeek, agoText } from './date'

describe('date helpers', () => {
  it('validates LocalDate strings', () => {
    expect(isLocalDate('2026-02-28')).toBe(true)
    expect(isLocalDate('2026-02-30')).toBe(false)
    expect(isLocalDate('2026-2-3')).toBe(false)
    expect(isLocalDate(null)).toBe(false)
  })

  it('does calendar math across month/year/DST boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09') // US DST start
    expect(diffDays('2026-01-01', '2026-12-31')).toBe(364)
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29')
  })

  it('computes week starts for Monday and Sunday', () => {
    expect(dayOfWeek('2026-12-01')).toBe(2) // Tuesday
    expect(startOfWeek('2026-12-01', 1)).toBe('2026-11-30')
    expect(startOfWeek('2026-12-01', 0)).toBe('2026-11-29')
    expect(startOfWeek('2026-11-29', 1)).toBe('2026-11-23') // Sunday → previous Monday
  })

  it('resolves the calendar day in a given time zone', () => {
    const instant = new Date('2026-12-01T20:30:00Z')
    expect(dateInZone(instant, 'UTC')).toBe('2026-12-01')
    expect(dateInZone(instant, 'Asia/Bangkok')).toBe('2026-12-02') // UTC+7
    expect(dateInZone(instant, 'America/Los_Angeles')).toBe('2026-12-01')
  })

  it('enumerates inclusive ranges', () => {
    expect(eachDay('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  })
})

describe('agoText', () => {
  const now = Date.parse('2026-12-27T10:00:00Z')
  it('reads like a person', () => {
    expect(agoText(null, now)).toBe('ยังไม่เคยซิงค์')
    expect(agoText('2026-12-27T09:59:40Z', now)).toBe('เมื่อกี้')
    expect(agoText('2026-12-27T09:58:00Z', now)).toBe('2 นาทีก่อน')
    expect(agoText('2026-12-27T07:00:00Z', now)).toBe('3 ชม.ก่อน')
    expect(agoText('2026-12-26T08:00:00Z', now)).toBe('เมื่อวาน')
  })
})
