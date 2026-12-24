import { describe, expect, it } from 'vitest'
import { inboxId, parseDate, parseInboxRow, parseMood, parseTime } from './inboxParse'
import type { ExpenseCategory } from '@/domain/money'

const cat = (id: string, name: string) => ({ id, name, icon: '', monthlyBudget: 0, order: 0, createdAt: '', updatedAt: '' }) as ExpenseCategory
const ctx = { today: '2026-12-14', categories: [cat('food', 'ค่าอาหาร'), cat('drink', 'ค่ากาแฟ/เครื่องดื่ม'), cat('other', 'อื่นๆ')] }

describe('parseDate / parseTime', () => {
  it('reads common date forms', () => {
    expect(parseDate('2026-12-31', ctx.today)).toBe('2026-12-31')
    expect(parseDate('31/12/2026', ctx.today)).toBe('2026-12-31')
    expect(parseDate('31/12/2569', ctx.today)).toBe('2026-12-31')
    expect(parseDate('5/1/69', ctx.today)).toBe('2026-01-05')
    expect(parseDate('พรุ่งนี้', ctx.today)).toBe('2026-12-15')
    expect(parseDate(46370, ctx.today)).toBe('2026-12-14') // Sheets serial
    expect(parseDate('', ctx.today)).toBeNull()
    expect(parseDate('31/02/2026', ctx.today)).toBeUndefined()
    expect(parseDate('สักวัน', ctx.today)).toBeUndefined()
  })
  it('reads times', () => {
    expect(parseTime('9:30')).toBe('09:30')
    expect(parseTime('14.05 น.')).toBe('14:05')
    expect(parseTime(0.4375)).toBe('10:30')
    expect(parseTime('')).toBeNull()
    expect(parseTime('25:00')).toBeUndefined()
  })
})

describe('parseInboxRow', () => {
  it('builds a task with priority and time', () => {
    const r = parseInboxRow(['งาน', 'เปิด PO วัตถุดิบ', '2026-12-17', '10:00', '', 'งาน', 'สูง', 'ซัพ A'], ctx)
    expect(r).toEqual({ ok: true, row: { kind: 'task', data: { title: 'เปิด PO วัตถุดิบ', date: '2026-12-17', startTime: '10:00', priority: 'high', category: 'งาน', notes: 'ซัพ A' } } })
  })

  it('drops a task time when there is no date', () => {
    const r = parseInboxRow(['task', 'โทรหาซัพ', '', '10:00'], ctx)
    expect(r.ok === true && r.row.kind === 'task' && r.row.data.startTime).toBeNull()
  })

  it('builds an expense, guessing the category and payment method', () => {
    const r = parseInboxRow(['รายจ่าย', 'กาแฟ', '', '', '85', '', 'โอน'], ctx)
    expect(r.ok).toBe(true)
    if (r.ok === true && r.row.kind === 'expense') {
      expect(r.row.data).toMatchObject({ paidAt: '2026-12-14', amount: 85, merchant: 'กาแฟ', paymentMethod: 'โอน/พร้อมเพย์' })
      expect(['drink', 'food']).toContain(r.row.data.categoryId)
    }
  })

  it('uses a named category and falls back to อื่นๆ', () => {
    const named = parseInboxRow(['รายจ่าย', 'ข้าวกล่อง', '', '', '1,250 บาท', 'ค่าอาหาร'], ctx)
    expect(named.ok === true && named.row.kind === 'expense' && named.row.data).toMatchObject({ categoryId: 'food', amount: 1250 })
    const other = parseInboxRow(['รายจ่าย', 'xyzabc', '', '', 10], ctx)
    expect(other.ok === true && other.row.kind === 'expense' && other.row.data.categoryId).toBe('other')
  })

  it('reports problems in Thai', () => {
    expect(parseInboxRow(['รายจ่าย', 'กาแฟ'], ctx)).toMatchObject({ ok: false })
    expect(parseInboxRow(['อะไรนะ', 'x'], ctx)).toMatchObject({ ok: false, error: expect.stringContaining('ไม่รู้จักประเภท') })
    expect(parseInboxRow(['งาน', 'x', 'สักวัน'], ctx)).toMatchObject({ ok: false, error: expect.stringContaining('วันที่') })
    expect(parseInboxRow(['ออกกำลังกาย', 'วิ่ง'], ctx)).toMatchObject({ ok: false })
  })

  it('skips empty and already-handled rows', () => {
    expect(parseInboxRow([], ctx)).toEqual({ ok: 'skip' })
    expect(parseInboxRow(['งาน', 'x', '', '', '', '', '', '', '✅ นำเข้าแล้ว'], ctx)).toEqual({ ok: 'skip' })
  })

  it('builds workouts, notes and groceries', () => {
    expect(parseInboxRow(['ออกกำลังกาย', 'วิ่ง', '', '06:00', '30 นาที', '', 'หนัก'], ctx)).toMatchObject({ ok: true, row: { kind: 'workout', data: { type: 'วิ่ง', minutes: 30, intensity: 'hard', date: '2026-12-14', time: '06:00' } } })
    expect(parseInboxRow(['ไอเดีย', 'Dashboard DOS', '', '', '', '', '', 'แยกตามกลุ่มสินค้า'], ctx)).toMatchObject({ ok: true, row: { kind: 'idea', data: { type: 'idea', content: 'แยกตามกลุ่มสินค้า' } } })
    expect(parseInboxRow(['ซื้อของ', 'ไข่', '', '', '2 แผง', 'ของสด'], ctx)).toMatchObject({ ok: true, row: { kind: 'grocery', data: { name: 'ไข่', qty: '2 แผง', section: 'ของสด' } } })
  })
})

describe('mood rows', () => {
  it('reads numbers, emoji and words', () => {
    expect(parseMood('4')).toBe(4)
    expect(parseMood(5)).toBe(5)
    expect(parseMood('🤩')).toBe(5)
    expect(parseMood('☹️')).toBe(null)
    expect(parseMood('เฉย ๆ')).toBe(3)
    expect(parseMood('ไม่ค่อยดี')).toBe(2)
    expect(parseMood('7')).toBe(null)
  })
  it('builds a mood row (date defaults to today)', () => {
    expect(parseInboxRow(['อารมณ์', '🙂', '', '', '', '', '', 'ปิดยอดสต๊อกทัน'], ctx)).toMatchObject({ ok: true, row: { kind: 'mood', data: { mood: 4, date: '2026-12-14', moodNote: 'ปิดยอดสต๊อกทัน' } } })
    expect(parseInboxRow(['mood', 'งง'], ctx)).toMatchObject({ ok: false })
  })
})

describe('inboxId', () => {
  it('is stable per row and differs between rows', () => {
    const cells = ['งาน', 'x']
    expect(inboxId(2, cells)).toBe(inboxId(2, [...cells, '', '', '', '', '', '', '✅ ok']))
    expect(inboxId(2, cells)).not.toBe(inboxId(3, cells))
    expect(inboxId(2, cells)).not.toBe(inboxId(2, ['งาน', 'y']))
  })
})
