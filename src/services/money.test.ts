import { beforeEach, describe, expect, it } from 'vitest'
import { db, DATA_TABLES } from '@/db/db'
import { ExpenseCategorySchema, ExpenseSchema, SEED_CATEGORIES, type ExpenseCategory } from '@/domain/money'
import { setTimeZone } from '@/lib/date'
import {
  budgetImpact,
  dateHintFromRef,
  limitViolations,
  looksLikePerson,
  monthSummary,
  normalizeYear,
  parseExpenseCSV,
  parseQuickEntry,
  parseSlipQr,
  parseSlipText,
  parseThaiDate,
  sanitizePayee,
  sumBaht,
  yearMatrix,
} from '@/lib/money'
import { loadSettings } from './settings'
import { addExpense, applySetupPack, commitImport, DuplicateSlipError, ensureMoneySeed, generateRecurringExpenses, parseSetupPack, planImport, setIncome } from './money'

/** Fictional plan used by the tests (not anyone's real budget). */
const TEST_PACK = {
  type: 'life-os-money-setup',
  version: 1,
  baseIncome: 20000,
  categories: [
    { name: 'ค่าอาหาร', monthlyBudget: 3000 },
    { name: 'ค่ากาแฟ/เครื่องดื่ม', monthlyBudget: 800 },
    { name: 'ค่าบ้าน/ที่พัก', monthlyBudget: 4000 },
    { name: 'ผ่อน/หนี้สิน', monthlyBudget: 1500 },
    { name: 'บันเทิง/พักผ่อน', monthlyBudget: 1000, maxPerMonth: 2, maxPerTxn: 500 },
  ],
  recurring: [
    { name: 'ค่าเช่า (ตัวอย่าง)', amount: 4000, category: 'ค่าบ้าน/ที่พัก', dayOfMonth: 1, startMonth: '2026-12' },
    { name: 'ผ่อนของ (ตัวอย่าง)', amount: 1000, category: 'ผ่อน/หนี้สิน', dayOfMonth: 5, startMonth: '2026-12', endMonth: '2027-01' },
    { name: 'สมาชิกรายเดือน (ตัวอย่าง)', amount: 300, category: 'ค่ากาแฟ/เครื่องดื่ม', dayOfMonth: 31, startMonth: '2026-12' },
  ],
}
async function setupTestPlan() {
  await ensureMoneySeed()
  await applySetupPack(parseSetupPack(JSON.stringify(TEST_PACK)))
}
import { exportBundle, importBundle, parseBundle } from './backup'

const meta = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const cat = (id: string, name: string, monthlyBudget: number, p: Partial<ExpenseCategory> = {}) => ExpenseCategorySchema.parse({ id, name, monthlyBudget, ...meta, ...p })
const exp = (paidAt: string, amount: number, categoryId: string, merchant = '') => ExpenseSchema.parse({ id: Math.random().toString(36), paidAt, amount, categoryId, merchant, ...meta })

describe('พ.ศ. → ค.ศ.', () => {
  it('converts years', () => {
    expect(normalizeYear(69)).toBe(2026)
    expect(normalizeYear(2569)).toBe(2026)
    expect(normalizeYear(2026)).toBe(2026)
  })
  it('parses Thai slip dates', () => {
    expect(parseThaiDate('9 พ.ย. 69')).toBe('2026-11-09')
    expect(parseThaiDate('09 พ.ย. 2569 07:36 น.')).toBe('2026-11-09')
    expect(parseThaiDate('1 ธันวาคม 2569')).toBe('2026-12-01')
    expect(parseThaiDate('15 มี.ค. 70')).toBe('2027-03-15')
    expect(parseThaiDate('3 ม.ค. 70')).toBe('2027-01-03')
    expect(parseThaiDate('9 พย 69')).toBe('2026-11-09') // OCR dropped the dots
    expect(parseThaiDate('09/11/2569')).toBe('2026-11-09')
    expect(parseThaiDate('09/11/69')).toBe('2026-11-09')
    expect(parseThaiDate('09/11/2026')).toBe('2026-11-09')
    expect(parseThaiDate('9 Nov 2026')).toBe('2026-11-09')
    expect(parseThaiDate('31 ก.พ. 69')).toBeNull()
  })
})

describe('budget maths', () => {
  const food = cat('food', 'ค่าอาหาร', 4000)
  const fun = cat('fun', 'บันเทิง/พักผ่อน', 1600, { maxPerMonth: 2, maxPerTxn: 800 })
  const expenses = [
    exp('2026-11-09T12:41', 52, 'food'),
    exp('2026-11-10', 0.1, 'food'),
    exp('2026-11-11', 0.2, 'food'),
    exp('2026-11-13', 889, 'fun'),
    exp('2026-11-18', 1000, 'fun'),
    exp('2026-12-01', 99, 'food'), // other month
  ]

  it('sums without floating point drift', () => {
    expect(sumBaht([0.1, 0.2])).toBe(0.3)
  })

  it('computes spent / remaining / % / status per category', () => {
    const s = monthSummary({ month: '2026-11', expenses, categories: [food, fun], income: 22500, baseIncome: 20000, surplusSaveRate: 0.7, warnAt: 0.8 })
    const f = s.rows.find((r) => r.category.id === 'food')!
    expect(f.spent).toBe(52.3)
    expect(f.remaining).toBe(3947.7)
    expect(f.status).toBe('ok')
    const e = s.rows.find((r) => r.category.id === 'fun')!
    expect(e.spent).toBe(1889)
    expect(e.status).toBe('over')
    expect(s.spent).toBe(1941.3)
    expect(s.count).toBe(5)
    expect(s.top[0].amount).toBe(1000)
  })

  it('surplus rule: income − fixed planning base, save 70%', () => {
    const s = monthSummary({ month: '2026-11', expenses, categories: [food, fun], income: 22500, baseIncome: 20000, surplusSaveRate: 0.7, warnAt: 0.8 })
    expect(s.surplus).toBe(2500)
    expect(s.suggestedSaving).toBe(1750)
    expect(s.actualLeft).toBe(20558.7)
    const low = monthSummary({ month: '2026-11', expenses, categories: [food], income: 19000, baseIncome: 20000, surplusSaveRate: 0.7, warnAt: 0.8 })
    expect(low.surplus).toBe(-1000)
    expect(low.suggestedSaving).toBe(0)
    const none = monthSummary({ month: '2026-11', expenses, categories: [food], income: null, baseIncome: 20000, surplusSaveRate: 0.7, warnAt: 0.8 })
    expect(none.suggestedSaving).toBeNull()
  })

  it('alerts at 80% and when crossing the budget', () => {
    expect(budgetImpact(700, 50, 1000, 0.8)).toBeNull()
    expect(budgetImpact(700, 100, 1000, 0.8)).toBe('warn')
    expect(budgetImpact(950, 60, 1000, 0.8)).toBe('over')
    expect(budgetImpact(1000, 0, 1000, 0.8)).toBeNull()
  })

  it('entertainment: 2 times a month, max 800 each', () => {
    expect(limitViolations(fun, 1, 500)).toEqual([])
    expect(limitViolations(fun, 2, 500)[0]).toContain('ครั้งที่ 3')
    expect(limitViolations(fun, 0, 889)[0]).toContain('800')
  })

  it('builds a category × 12 month matrix', () => {
    const m = yearMatrix(2026, expenses, [food, fun])
    expect(m.rows[0].values[10]).toBe(52.3)
    expect(m.rows[0].values[11]).toBe(99)
    expect(m.totals[10]).toBe(1941.3)
    expect(m.grandTotal).toBe(2040.3)
  })
})

describe('quick entry', () => {
  const cats = SEED_CATEGORIES.map((c, i) => cat(`c${i}`, c.name, 1000))
  const id = (name: string) => cats.find((c) => c.name === name)!.id
  it('parses "กาแฟ 85"', () => {
    expect(parseQuickEntry('กาแฟ 85', cats)).toMatchObject({ amount: 85, merchant: 'กาแฟ', categoryId: id('ค่ากาแฟ/เครื่องดื่ม'), paymentMethod: null })
  })
  it('handles method words, order and decimals', () => {
    expect(parseQuickEntry('grab 120 โอน', cats)).toMatchObject({ amount: 120, merchant: 'grab', categoryId: id('ค่าเดินทาง/น้ำมัน'), paymentMethod: 'โอน/พร้อมเพย์' })
    expect(parseQuickEntry('1,243.50 ซูชิ บัตรเครดิต', cats)).toMatchObject({ amount: 1243.5, categoryId: id('ค่าอาหาร'), paymentMethod: 'บัตรเครดิต' })
    expect(parseQuickEntry('น้ำมัน 80', cats)?.categoryId).toBe(id('ค่าเดินทาง/น้ำมัน')) // not "น้ำ"
    expect(parseQuickEntry('ขนม 40', cats)?.categoryId).toBe(id('ค่าอาหาร')) // not "นม"
    expect(parseQuickEntry('ข้าว 60 เมื่อวาน', cats, [], '2026-12-01')?.date).toBe('2026-11-30')
    expect(parseQuickEntry('กาแฟ', cats)).toBeNull()
  })
  it('learns from history', () => {
    const r = parseQuickEntry('Sample Coffee 50', cats, [{ merchant: 'sample coffee', categoryId: id('อื่นๆ'), paidAt: '2026-11-18' }])
    expect(r?.categoryId).toBe(id('อื่นๆ'))
  })
})

describe('slips + privacy', () => {
  it('never keeps a private person name', () => {
    expect(looksLikePerson('นาย สมชาย ใ')).toBe(true)
    expect(looksLikePerson('น.ส. สมหญิง ร')).toBe(true)
    expect(looksLikePerson('MR. SOMCHAI J')).toBe(true)
    expect(looksLikePerson('SOMCHAI J')).toBe(true)
    expect(looksLikePerson('ข้าวมันไก่นายเนย')).toBe(false)
    expect(looksLikePerson('บจก. เซ็นทรัล เรสตอรองส์ กรุ๊ป')).toBe(false)
    expect(looksLikePerson('ร้านกาแฟ หจก.ตัวอย่างบริการ')).toBe(false)
    expect(sanitizePayee('นาย สมชาย ใ', 'ค่าเดินทาง/น้ำมัน')).toBe('ค่ารถ (โอนให้คนขับ)')
    expect(sanitizePayee('นาย สมชาย ใ')).toBe('โอนให้บุคคล (พร้อมเพย์)')
    expect(sanitizePayee('Sample Coffee')).toBe('Sample Coffee')
  })

  it('reads the transaction ref from a slip QR (BOT format)', () => {
    const inner = '0006000001' + '0103004' + '0220016313073615DPM00001'
    const payload = `00${String(inner.length).padStart(2, '0')}${inner}5102TH91041234`
    expect(parseSlipQr(payload)).toEqual({ transRef: '016313073615DPM00001', bankCode: '004' })
    expect(parseSlipQr('hello world')).toBeNull()
  })

  it('derives a date/time hint from bank refs', () => {
    expect(dateHintFromRef('016313073615DPM00001', '2026-12-01')).toEqual({ date: '2026-11-09', time: '07:36' })
    expect(dateHintFromRef('20261115TESTREF0000000001', '2026-12-01')).toEqual({ date: '2026-11-15', time: null })
  })

  it('extracts fields from OCR text of a slip', () => {
    const text = `โอนเงินสำเร็จ\n9 พ.ย. 69 07:36 น.\nนาย ผู้โอน ก\nธ.กสิกรไทย\nxxx-x-x1234-x\nนาย สมชาย ใ\nพร้อมเพย์\nxxx-xxx-5678\nเลขที่รายการ:\n016313073615DPM00001\nจำนวน:\n55.00 บาท\nค่าธรรมเนียม:\n0.00 บาท`
    const f = parseSlipText(text)
    expect(f.date).toBe('2026-11-09')
    expect(f.time).toBe('07:36')
    expect(f.amount).toBe(55)
    expect(f.ref).toBe('016313073615DPM00001')
    expect(looksLikePerson(f.payee ?? '')).toBe(true)
  })
})

describe('CSV import from the old sheet', () => {
  const csv = [
    'วันที่,ยอด (บาท),หมวด,ร้าน/รายละเอียด,วิธีจ่าย,หมายเหตุ',
    '09/11/2026,29.00,ค่าเดินทาง/น้ำมัน,BTS เติมเงิน (ตัวอย่าง),โอน/พร้อมเพย์,07:36 น. · อ้างอิง 016313073615DPM00001',
    '15/11/2026,"1,243.00",ค่าอาหาร,ร้านซูชิ (ตัวอย่าง),โอน/พร้อมเพย์,18:17 น. · จ่าย QR ผ่าน SCB · อ้างอิง 20261115TESTREF0000000001',
    '10/11/2026,102.00,ของใช้/ช้อปปิ้ง,ผงซักฟอก,,คุณบอมแจ้งยอด ไม่มีสลิป',
    '01/12/2026,"5,000.00",ค่าบ้าน/ที่พัก,ค่าเช่า (ตัวอย่าง),,รายจ่ายคงที่ประจำเดือน',
    'bad,row,,,,',
  ].join('\n')

  it('parses rows, time, ref, method and keeps the remaining note', () => {
    const { rows, errors } = parseExpenseCSV(csv)
    expect(errors).toHaveLength(1)
    expect(rows[0]).toMatchObject({ paidAt: '2026-11-09T07:36', amount: 29, slipRef: '016313073615DPM00001', paymentMethod: 'โอน/พร้อมเพย์', note: '' })
    expect(rows[1]).toMatchObject({ amount: 1243, note: 'จ่าย QR ผ่าน SCB' })
    expect(rows[2]).toMatchObject({ paidAt: '2026-11-10', paymentMethod: null, slipRef: null })
    expect(rows[3].isFixed).toBe(true)
  })
})

describe('money service', () => {
  beforeEach(async () => {
    setTimeZone('Asia/Bangkok')
    await Promise.all([...DATA_TABLES, 'snapshots', 'reminderLog'].map((t) => db.table(t).clear()))
    await loadSettings()
  })

  it('seeds 12 generic categories once (no personal amounts in code)', async () => {
    await ensureMoneySeed()
    await ensureMoneySeed()
    const cats = await db.expenseCategories.toArray()
    expect(cats).toHaveLength(12)
    expect(sumBaht(cats.map((c) => c.monthlyBudget))).toBe(0)
    expect(await db.recurringExpenses.count()).toBe(0)
  })

  it('applies a private setup pack: budgets, limits, base income, fixed expenses (idempotent)', async () => {
    await setupTestPlan()
    const r2 = await applySetupPack(parseSetupPack(JSON.stringify(TEST_PACK)))
    expect(r2.recurringAdded).toBe(0)
    const cats = await db.expenseCategories.toArray()
    expect(cats).toHaveLength(12)
    expect(cats.find((c) => c.name === 'บันเทิง/พักผ่อน')).toMatchObject({ monthlyBudget: 1000, maxPerMonth: 2, maxPerTxn: 500 })
    expect(await db.recurringExpenses.count()).toBe(3)
    expect((await db.settings.get('app'))?.money.baseIncome).toBe(20000)
    expect(() => parseSetupPack('{"type":"other"}')).toThrow()
  })

  it('prevents saving the same slip twice (slipRef)', async () => {
    await setupTestPlan()
    const c = (await db.expenseCategories.toArray())[0]
    await addExpense({ paidAt: '2026-11-09T07:36', amount: 29, categoryId: c.id, slipRef: '016313073615DPM00001' })
    await expect(addExpense({ paidAt: '2026-11-09T07:36', amount: 29, categoryId: c.id, slipRef: '016313073615DPM00001' })).rejects.toBeInstanceOf(DuplicateSlipError)
    // entries without a slip are fine, many of them
    await addExpense({ paidAt: '2026-11-10', amount: 102, categoryId: c.id })
    await addExpense({ paidAt: '2026-11-10', amount: 102, categoryId: c.id })
    expect(await db.expenses.filter((e) => e.source !== 'recurring').count()).toBe(3)
  })

  it('returns a budget alert when a save crosses 80% / 100%', async () => {
    await setupTestPlan()
    const coffee = (await db.expenseCategories.toArray()).find((c) => c.name === 'ค่ากาแฟ/เครื่องดื่ม')! // 800
    expect((await addExpense({ paidAt: '2026-11-01', amount: 600, categoryId: coffee.id })).alert).toBeNull()
    expect((await addExpense({ paidAt: '2026-11-02', amount: 50, categoryId: coffee.id })).alert?.kind).toBe('warn')
    const r = await addExpense({ paidAt: '2026-11-03', amount: 200, categoryId: coffee.id })
    expect(r.alert).toMatchObject({ kind: 'over', spent: 850, budget: 800 })
  })

  it('generates fixed expenses each month, once, until endMonth (day 31 clamps)', async () => {
    await setupTestPlan() // generates the current month (Dec 2026) already
    await db.expenses.clear()
    await db.recurringExpenses.toCollection().modify({ generatedThrough: null })
    expect(await generateRecurringExpenses('2026-12-01')).toBe(3)
    expect(await generateRecurringExpenses('2026-12-15')).toBe(0)
    expect(await generateRecurringExpenses('2027-01-01')).toBe(3)
    expect(await generateRecurringExpenses('2027-03-02')).toBe(4) // Feb + Mar, loan ended 2027-01
    const loan = await db.expenses.filter((e) => e.merchant === 'ผ่อนของ (ตัวอย่าง)').toArray()
    expect(loan.map((e) => e.paidAt).sort()).toEqual(['2026-12-05', '2027-01-05'])
    const sub = await db.expenses.filter((e) => e.merchant === 'สมาชิกรายเดือน (ตัวอย่าง)').toArray()
    expect(sub.map((e) => e.paidAt).sort()).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31'])
  })

  it('imports old sheet rows without duplicating fixed expenses or slips', async () => {
    await setupTestPlan()
    await generateRecurringExpenses('2026-12-01') // Dec fixed already created
    const csv = 'วันที่,ยอด (บาท),หมวด,ร้าน/รายละเอียด,วิธีจ่าย,หมายเหตุ\n09/11/2026,29.00,ค่าเดินทาง/น้ำมัน,BTS,โอน/พร้อมเพย์,07:36 น. · อ้างอิง 016313073615DPM00001\n01/12/2026,"4,000.00",ค่าบ้าน/ที่พัก,ค่าเช่า (ตัวอย่าง),,รายจ่ายคงที่ประจำเดือน'
    const plan = await planImport(parseExpenseCSV(csv).rows)
    expect(plan.toAdd).toHaveLength(1)
    expect(plan.duplicates).toHaveLength(1)
    await commitImport(plan)
    const again = await planImport(parseExpenseCSV(csv).rows)
    expect(again.toAdd).toHaveLength(0)
  })

  it('income is one per month and survives backup round-trip', async () => {
    await setupTestPlan()
    await setIncome('2026-12', 27000)
    await setIncome('2026-12', 28500)
    expect(await db.incomes.count()).toBe(1)
    const c = (await db.expenseCategories.toArray())[0]
    await addExpense({ paidAt: '2026-12-02', amount: 85, categoryId: c.id, slipRef: 'REF1234567890' })
    const json = JSON.stringify(await exportBundle())
    await importBundle(parseBundle(json), 'replace')
    expect((await db.incomes.toArray())[0].amount).toBe(28500)
    expect(await db.expenses.where('slipRef').equals('REF1234567890').count()).toBe(1)
  })
})

describe('import keeps genuine look-alike rows', () => {
  beforeEach(async () => {
    setTimeZone('Asia/Bangkok')
    await Promise.all([...DATA_TABLES, 'snapshots', 'reminderLog'].map((t) => db.table(t).clear()))
    await loadSettings()
    await ensureMoneySeed()
  })
  it('two BTS top-ups of 29 on the same day are both imported; re-import adds nothing', async () => {
    const csv = 'วันที่,ยอด (บาท),หมวด,ร้าน/รายละเอียด,วิธีจ่าย,หมายเหตุ\n' +
      '09/11/2026,29.00,ค่าเดินทาง/น้ำมัน,BTS เติมเงินบัตร,โอน/พร้อมเพย์,07:36 น. · อ้างอิง 016313073615DPM00001\n' +
      '09/11/2026,29.00,ค่าเดินทาง/น้ำมัน,BTS เติมเงินบัตร,โอน/พร้อมเพย์,17:15 น. · อ้างอิง 016313171540DPM00002\n' +
      '10/11/2026,40.00,ค่าอาหาร,ขนม,,ไม่มีสลิป\n' +
      '10/11/2026,40.00,ค่าอาหาร,ขนม,,ไม่มีสลิป'
    const first = await planImport(parseExpenseCSV(csv).rows)
    expect(first.toAdd).toHaveLength(4)
    await commitImport(first)
    const again = await planImport(parseExpenseCSV(csv).rows)
    expect(again.toAdd).toHaveLength(0)
    expect(again.duplicates).toHaveLength(4)
  })
  it('does not guess a category from a person name ("สมชาย" ≠ ชา)', async () => {
    const { guessCategoryName } = await import('@/lib/money')
    expect(guessCategoryName('นาย สมชาย ใ')).toBeNull()
    expect(guessCategoryName('ชาไทย')).toBe('ค่ากาแฟ/เครื่องดื่ม')
  })
})
