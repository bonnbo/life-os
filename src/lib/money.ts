/**
 * Pure money logic: budget maths, Thai date parsing (พ.ศ. → ค.ศ.), quick
 * entry, slip text / QR parsing, payee privacy, CSV import parsing.
 * No DB access – everything here is unit-tested.
 */
import type { Expense, ExpenseCategory, PaymentMethod } from '@/domain/money'
import { PAYMENT_METHODS } from '@/domain/money'
import { addDays, daysInMonth, isLocalDate } from './date'

/* ======================= amounts ======================= */

export const toSatang = (b: number) => Math.round(b * 100)
export const fromSatang = (s: number) => s / 100
export function sumBaht(xs: number[]) {
  return fromSatang(xs.reduce((a, b) => a + toSatang(b), 0))
}

export function fmtBaht(n: number, opts: { sign?: boolean; decimals?: 'auto' | 2 } = {}) {
  const decimals = opts.decimals === 2 || Math.round(n * 100) % 100 !== 0 ? 2 : 0
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  const sign = n < 0 ? '−' : opts.sign && n > 0 ? '+' : ''
  return `${sign}${s}`
}

/** Parse "1,243.00", "฿85", "85.-" → number | null */
export function parseAmount(s: string): number | null {
  const m = s.replace(/[฿,\s]/g, '').replace(/\.-$/, '').match(/^-?\d+(\.\d{1,2})?$/)
  if (!m) return null
  const n = Number(m[0])
  return Number.isFinite(n) ? n : null
}

/* ======================= months ======================= */

export const monthOf = (paidAt: string) => paidAt.slice(0, 7)

export function addMonthsYM(ym: string, n: number) {
  const [y, m] = ym.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}

export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let m = from; m <= to; m = addMonthsYM(m, 1)) out.push(m)
  return out
}

const TH_MONTHS_LONG = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']
const TH_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
export function monthLabel(ym: string, short = false) {
  const [y, m] = ym.split('-').map(Number)
  return `${(short ? TH_MONTHS_SHORT : TH_MONTHS_LONG)[m - 1]} ${y}`
}

/** Clamp a day-of-month to the month length (31 → 28 in Feb). */
export function dateInMonth(ym: string, day: number) {
  return `${ym}-${String(Math.min(day, daysInMonth(`${ym}-01`))).padStart(2, '0')}`
}

/* ======================= Thai dates (พ.ศ. → ค.ศ.) ======================= */

/** Year as printed on a slip → Christian year. 2-digit years ≥ 40 are พ.ศ. (69 → 2569 → 2026). */
export function normalizeYear(y: number): number {
  if (y >= 2400) return y - 543 // พ.ศ. 4 หลัก
  if (y >= 1900) return y // ค.ศ. 4 หลัก
  if (y >= 40) return 2500 + y - 543 // พ.ศ. 2 หลัก
  return 2000 + y // ค.ศ. 2 หลัก (rare on Thai slips)
}

const MONTH_PATTERNS: [RegExp, number][] = [
  ...TH_MONTHS_LONG.map((n, i) => [new RegExp(n), i + 1] as [RegExp, number]),
  // abbreviations with optional / OCR-dropped dots, e.g. "พ.ย.", "พ.ย", "พย"
  ...TH_MONTHS_SHORT.map((s, i) => [new RegExp(s.replace(/\./g, '').split('').join('\\.?\\s?') + '\\.?'), i + 1] as [RegExp, number]),
  ...['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].map((n, i) => [new RegExp(`\\b${n}[a-z]*\\.?`, 'i'), i + 1] as [RegExp, number]),
]

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function mk(y: number, m: number, d: number): string | null {
  const s = `${y}-${pad(m)}-${pad(d)}`
  return isLocalDate(s) ? s : null
}

/**
 * Find a date in free text (slip OCR, notes) and return ISO "YYYY-MM-DD" (ค.ศ.).
 * Handles "9 พ.ย. 69", "09 พฤศจิกายน 2569", "09/11/2569", "09/11/69", "9 Nov 2026", "2026-11-09".
 */
export function parseThaiDate(text: string): string | null {
  const t = text.replace(/\s+/g, ' ')
  const iso = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/)
  if (iso) return mk(normalizeYear(+iso[1]), +iso[2], +iso[3])
  const num = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/)
  if (num) return mk(normalizeYear(+num[3]), +num[2], +num[1])
  for (const [re, month] of MONTH_PATTERNS) {
    const src = `(\\d{1,2})\\s*${re.source}\\s*(\\d{2,4})`
    const m = t.match(new RegExp(src, re.flags))
    if (m) return mk(normalizeYear(+m[m.length - 1]), month, +m[1])
  }
  return null
}

/** "07:36", "7.36 น.", "07:36:15" → "07:36" */
export function parseTime(text: string): string | null {
  const m = text.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)(?:[:.][0-5]\d)?\s*(?:น\.?|นาฬิกา)?/)
  return m ? `${pad(+m[1])}:${m[2]}` : null
}

/* ======================= budget maths ======================= */

export type BudgetStatus = 'ok' | 'warn' | 'over' | 'none'

export interface CategoryRow {
  category: ExpenseCategory
  spent: number
  budget: number
  remaining: number
  pct: number | null
  count: number
  status: BudgetStatus
}

export function statusOf(spent: number, budget: number, warnAt: number): BudgetStatus {
  if (budget <= 0) return spent > 0 ? 'over' : 'none'
  if (toSatang(spent) > toSatang(budget)) return 'over'
  if (spent >= budget * warnAt) return 'warn'
  return 'ok'
}

export interface MonthSummary {
  month: string
  rows: CategoryRow[]
  spent: number
  budget: number
  remainingBudget: number
  income: number | null
  /** income − spent */
  actualLeft: number | null
  base: number
  /** income − base (base = the fixed planning income set by the user) */
  surplus: number | null
  /** surplus × rate, never negative */
  suggestedSaving: number | null
  top: Expense[]
  count: number
}

export function monthSummary(opts: {
  month: string
  expenses: Expense[]
  categories: ExpenseCategory[]
  income: number | null
  baseIncome: number
  surplusSaveRate: number
  warnAt: number
  topN?: number
}): MonthSummary {
  const inMonth = opts.expenses.filter((e) => monthOf(e.paidAt) === opts.month)
  const rows = [...opts.categories]
    .sort((a, b) => a.order - b.order)
    .map((c) => {
      const items = inMonth.filter((e) => e.categoryId === c.id)
      const spent = sumBaht(items.map((e) => e.amount))
      return {
        category: c,
        spent,
        budget: c.monthlyBudget,
        remaining: fromSatang(toSatang(c.monthlyBudget) - toSatang(spent)),
        pct: c.monthlyBudget > 0 ? spent / c.monthlyBudget : null,
        count: items.length,
        status: statusOf(spent, c.monthlyBudget, opts.warnAt),
      }
    })
  const spent = sumBaht(inMonth.map((e) => e.amount))
  const budget = sumBaht(opts.categories.map((c) => c.monthlyBudget))
  const surplus = opts.income === null ? null : fromSatang(toSatang(opts.income) - toSatang(opts.baseIncome))
  return {
    month: opts.month,
    rows,
    spent,
    budget,
    remainingBudget: fromSatang(toSatang(budget) - toSatang(spent)),
    income: opts.income,
    actualLeft: opts.income === null ? null : fromSatang(toSatang(opts.income) - toSatang(spent)),
    base: opts.baseIncome,
    surplus,
    suggestedSaving: surplus === null ? null : fromSatang(Math.round(Math.max(0, toSatang(surplus)) * opts.surplusSaveRate)),
    top: [...inMonth].sort((a, b) => b.amount - a.amount || b.paidAt.localeCompare(a.paidAt)).slice(0, opts.topN ?? 5),
    count: inMonth.length,
  }
}

/** Effect of adding `amount` to a category already at `spentBefore`. */
export function budgetImpact(spentBefore: number, amount: number, budget: number, warnAt: number): 'over' | 'warn' | null {
  if (budget <= 0) return null
  const after = toSatang(spentBefore) + toSatang(amount)
  if (after > toSatang(budget)) return 'over'
  if (toSatang(spentBefore) < toSatang(budget * warnAt) && after >= toSatang(budget * warnAt)) return 'warn'
  return null
}

/** Category limits such as "entertainment: 2 times / month, ≤ 800 per time". */
export function limitViolations(category: ExpenseCategory, countThisMonth: number, amount: number): string[] {
  const out: string[] = []
  if (category.maxPerTxn !== null && toSatang(amount) > toSatang(category.maxPerTxn)) {
    out.push(`${category.name} กำหนดไว้ไม่เกิน ${fmtBaht(category.maxPerTxn)} บาท/ครั้ง (รายการนี้ ${fmtBaht(amount)} บาท)`)
  }
  if (category.maxPerMonth !== null && countThisMonth + 1 > category.maxPerMonth) {
    out.push(`${category.name} กำหนดไว้ ${category.maxPerMonth} ครั้ง/เดือน — นี่จะเป็นครั้งที่ ${countThisMonth + 1}`)
  }
  return out
}

export interface YearMatrix {
  year: number
  months: string[]
  rows: { category: ExpenseCategory; values: number[]; total: number; budgetYear: number }[]
  totals: number[]
  grandTotal: number
}

export function yearMatrix(year: number, expenses: Expense[], categories: ExpenseCategory[]): YearMatrix {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`)
  const cents = new Map<string, number>()
  for (const e of expenses) {
    if (!e.paidAt.startsWith(String(year))) continue
    const k = `${e.categoryId}|${monthOf(e.paidAt)}`
    cents.set(k, (cents.get(k) ?? 0) + toSatang(e.amount))
  }
  const rows = [...categories]
    .sort((a, b) => a.order - b.order)
    .map((c) => {
      const values = months.map((m) => fromSatang(cents.get(`${c.id}|${m}`) ?? 0))
      return { category: c, values, total: sumBaht(values), budgetYear: c.monthlyBudget * 12 }
    })
  const totals = months.map((_, i) => sumBaht(rows.map((r) => r.values[i])))
  return { year, months, rows, totals, grandTotal: sumBaht(totals) }
}

/* ======================= category guessing / quick entry ======================= */

const norm = (s: string) => s.toLocaleLowerCase('th').replace(/\s+/g, ' ').trim()
/** "ค่ากาแฟ-เครื่องดื่ม" ≈ "ค่ากาแฟ/เครื่องดื่ม" */
export const catKey = (s: string) => norm(s).replace(/[\s/\\\-–_]+/g, '')

/** keyword → seed category name. Longest keyword wins. */
const KEYWORDS: Record<string, string[]> = {
  'ค่าอาหาร': ['ข้าว', 'อาหาร', 'ก๋วยเตี๋ยว', 'ส้มตำ', 'หมูกระทะ', 'ชาบู', 'ซูชิ', 'sushi', 'kfc', 'mcdonald', 'แมค', 'pizza', 'พิซซ่า', 'ขนม', 'โดนัท', 'donut', 'เบเกอรี่', 'bakery', 'ผลไม้', 'ข้าวมันไก่', 'ตามสั่ง', 'มื้อ', 'grabfood', 'lineman', 'foodpanda', 'บุฟเฟ่ต์', 'หมาล่า', 'ไก่ทอด', 'สุกี้'],
  'ค่ากาแฟ/เครื่องดื่ม': ['กาแฟ', 'coffee', 'cafe', 'คาเฟ่', 'อเมซอน', 'amazon', 'starbucks', 'สตาร์บัค', 'ชานม', 'ชาไทย', 'ชาเขียว', 'น้ำดื่ม', 'น้ำเปล่า', 'เครื่องดื่ม', 'โปรตีน', 'นมสด', 'นมโปรตีน', 'ลาเต้', 'latte', 'อเมริกาโน่', 'โกโก้', 'น้ำปั่น', 'ชาชีส', 'ชามะนาว'],
  'ค่าเดินทาง/น้ำมัน': ['grab', 'bolt', 'bts', 'mrt', 'วิน', 'แท็กซี่', 'taxi', 'ค่ารถ', 'รถเมล์', 'น้ำมัน', 'ปตท', 'ptt', 'shell', 'บางจาก', 'caltex', 'ทางด่วน', 'easypass', 'ค่าเดินทาง', 'airport', 'รถไฟ', 'ที่จอดรถ', 'tim tvm', 'tvm'],
  'บิล/สาธารณูปโภค': ['ค่าไฟ', 'ค่าน้ำประปา', 'ค่าน้ำ', 'เน็ต', 'internet', 'ais', 'true', 'dtac', 'โทรศัพท์', 'netflix', 'spotify', 'youtube', 'claude', 'icloud', 'google one', 'บิล', 'mpay'],
  'ค่าบ้าน/ที่พัก': ['ค่าเช่า', 'ค่าห้อง', 'คอนโด', 'ค่าส่วนกลาง', 'หอพัก', 'ที่พัก'],
  'ของใช้/ช้อปปิ้ง': ['ของใช้', 'shopee', 'lazada', 'น้ำยา', 'สบู่', 'ยาสีฟัน', 'แชมพู', 'ทิชชู่', 'ช้อป', 'เสื้อ', 'กางเกง', 'รองเท้า', 'ikea', 'watsons', 'ผงซักฟอก', 'ซักผ้า'],
  'สุขภาพ/ยา': ['ร้านยา', 'ยา', 'หมอ', 'คลินิก', 'โรงพยาบาล', 'วิตามิน', 'ฟิตเนส', 'หาหมอ', 'ทำฟัน'],
  'บันเทิง/พักผ่อน': ['หนัง', 'ดูหนัง', 'เมเจอร์', 'major', 'sf cinema', 'คอนเสิร์ต', 'เกม', 'game', 'เที่ยว', 'hangout', 'ปาร์ตี้', 'คาราโอเกะ', 'โบว์ลิ่ง', 'steam', 'สวนสนุก'],
  'ครอบครัว/ของฝาก': ['ของฝาก', 'ของขวัญ', 'ครอบครัว', 'ให้แม่', 'ให้พ่อ', 'ให้แฟน', 'ทำบุญ', 'ซองงาน'],
  'ผ่อน/หนี้สิน': ['ผ่อน', 'หนี้', 'ชำระบัตร', 'งวด'],
  'ออม/ลงทุน': ['ออม', 'ลงทุน', 'กองทุน', 'หุ้น', 'ssf', 'rmf', 'ทอง'],
}
const KEYWORD_LIST = Object.entries(KEYWORDS)
  .flatMap(([cat, kws]) => kws.map((k) => ({ k: norm(k), cat })))
  .sort((a, b) => b.k.length - a.k.length)

const METHOD_WORDS: { words: string[]; method: PaymentMethod }[] = [
  { words: ['เงินสด', 'สด', 'cash'], method: 'เงินสด' },
  { words: ['โอน', 'พร้อมเพย์', 'promptpay', 'pp', 'qr', 'สแกน'], method: 'โอน/พร้อมเพย์' },
  { words: ['บัตรเครดิต', 'เครดิต', 'credit'], method: 'บัตรเครดิต' },
  { words: ['บัตรเดบิต', 'เดบิต', 'debit'], method: 'บัตรเดบิต' },
  { words: ['wallet', 'e-wallet', 'ewallet', 'truemoney', 'ทรูมันนี่', 'shopeepay', 'linepay', 'rabbit'], method: 'e-Wallet' },
]

export function guessCategoryName(text: string): string | null {
  if (looksLikePerson(text)) return null
  const t = norm(text)
  for (const { k, cat } of KEYWORD_LIST) {
    if (/^[a-z0-9 ]+$/.test(k) ? new RegExp(`(^|[^a-z])${k}([^a-z]|$)`).test(t) : t.includes(k)) return cat
  }
  return null
}

export function findCategory(categories: ExpenseCategory[], name: string | null) {
  if (!name) return undefined
  const k = catKey(name)
  return categories.find((c) => catKey(c.name) === k)
}

export interface QuickEntry {
  amount: number
  merchant: string
  categoryId: string | null
  paymentMethod: PaymentMethod | null
  date: string | null
}

/**
 * "กาแฟ 85" · "85 กาแฟ" · "grab 120 โอน" · "ข้าวเที่ยง 65 เงินสด เมื่อวาน"
 * History (merchant → last category) wins over keywords.
 */
export function parseQuickEntry(
  input: string,
  categories: ExpenseCategory[],
  history: Pick<Expense, 'merchant' | 'categoryId' | 'paidAt'>[] = [],
  today?: string,
): QuickEntry | null {
  let tokens = input.trim().split(/\s+/).filter(Boolean)
  if (!tokens.length) return null
  let date: string | null = null
  if (today) {
    const rel: Record<string, number> = { วันนี้: 0, เมื่อวาน: -1, เมื่อวานซืน: -2 }
    tokens = tokens.filter((t) => {
      if (t in rel) {
        date = addDays(today, rel[t])
        return false
      }
      return true
    })
  }
  const amountIdx = tokens.map((t) => parseAmount(t)).reduce<number>((acc, v, i) => (v !== null && v > 0 ? i : acc), -1)
  if (amountIdx < 0) return null
  const amount = parseAmount(tokens[amountIdx])!
  const rest = tokens.filter((_, i) => i !== amountIdx)
  let paymentMethod: PaymentMethod | null = null
  const words = rest.filter((t) => {
    const n = norm(t)
    const hit = METHOD_WORDS.find((m) => m.words.includes(n))
    if (hit && !paymentMethod) {
      paymentMethod = hit.method
      return false
    }
    return true
  })
  const merchant = words.join(' ').trim()
  const seen = [...history].sort((a, b) => b.paidAt.localeCompare(a.paidAt)).find((h) => merchant && norm(h.merchant) === norm(merchant))
  const categoryId = seen?.categoryId ?? findCategory(categories, guessCategoryName(merchant))?.id ?? null
  return { amount, merchant, categoryId, paymentMethod, date }
}

export interface FrequentItem {
  merchant: string
  amount: number
  categoryId: string
  paymentMethod: PaymentMethod | null
  count: number
  /** the same thing written as quick entry text, e.g. "ข้าวเที่ยง 60" */
  text: string
}

/**
 * Most repeated (merchant, amount, category) combos in the recent history –
 * candidates for one-tap shortcuts. Needs at least `minCount` repeats.
 */
export function frequentItems(
  history: Pick<Expense, 'merchant' | 'amount' | 'categoryId' | 'paymentMethod' | 'paidAt'>[],
  opts: { since?: string; limit?: number; minCount?: number } = {},
): FrequentItem[] {
  const { since = '', limit = 8, minCount = 2 } = opts
  const groups = new Map<string, FrequentItem & { last: string }>()
  for (const e of history) {
    if (!e.merchant.trim() || e.paidAt < since) continue
    const key = `${norm(e.merchant)}|${toSatang(e.amount)}|${e.categoryId}`
    const g = groups.get(key)
    if (g) {
      g.count++
      if (e.paidAt > g.last) Object.assign(g, { last: e.paidAt, paymentMethod: e.paymentMethod, merchant: e.merchant.trim() })
    } else {
      groups.set(key, { merchant: e.merchant.trim(), amount: e.amount, categoryId: e.categoryId, paymentMethod: e.paymentMethod, count: 1, last: e.paidAt, text: '' })
    }
  }
  return [...groups.values()]
    .filter((g) => g.count >= minCount)
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, limit)
    .map(({ last: _last, ...g }) => ({ ...g, text: `${g.merchant} ${fmtBaht(g.amount).replace(/,/g, '')}` }))
}

/** Category + payment method of the most recent hand-entered expense (to pre-fill new ones). */
export function lastUsed(history: Pick<Expense, 'categoryId' | 'paymentMethod' | 'paidAt' | 'source' | 'createdAt'>[]) {
  const recent = history.filter((e) => e.source === 'manual' || e.source === 'quick').sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  return recent ? { categoryId: recent.categoryId, paymentMethod: recent.paymentMethod } : null
}

/* ======================= privacy: payee names ======================= */

const PERSON_TITLE = /^(นาย|นางสาว|นาง|น\.ส\.?|ด\.ช\.?|ด\.ญ\.?|เด็กชาย|เด็กหญิง|mr\.?|mrs\.?|ms\.?|miss)(\s|$|(?=[ก-๙]))/i
const BUSINESS = /(บจก|บมจ|บริษัท|หจก|ห้างหุ้นส่วน|ร้าน|สาขา|มูลนิธิ|โรงพยาบาล|คลินิก|co\.?,?\s*ltd|company|limited|corp|inc\b|shop|store|mart|cafe|coffee|restaurant|kshop|wongnai|grab|lineman|7-?eleven|เซเว่น|ปตท|ptt|central|major|เมเจอร์|cinema|bts|mrt|tvm|ais|true|dtac|mpay|scb|kbank|ktb|bbl|krungsri|ttb)/i

/** Does this look like a private person's name (as printed on a transfer slip)? */
export function looksLikePerson(name: string): boolean {
  const s = name.trim()
  if (!s) return false
  if (BUSINESS.test(s)) return false
  if (PERSON_TITLE.test(s)) return true
  // "SOMCHAI J" / "สมชาย ใ" – first name + masked surname initial
  return /^[A-Za-z]{2,}\s+[A-Za-z]\.?$/.test(s) || /^[ก-๙]{2,}\s+[ก-๙]\.?$/.test(s)
}

/**
 * Never store a private person's name: replace with a neutral description.
 * Business / merchant names are kept.
 */
export function sanitizePayee(name: string, categoryName?: string | null): string {
  const s = name.trim().replace(/\s+/g, ' ')
  if (!looksLikePerson(s)) return s.slice(0, 120)
  if (categoryName && catKey(categoryName) === catKey('ค่าเดินทาง/น้ำมัน')) return 'ค่ารถ (โอนให้คนขับ)'
  if (categoryName && catKey(categoryName) === catKey('ค่าอาหาร')) return 'ค่าอาหาร (โอนพร้อมเพย์)'
  if (categoryName && catKey(categoryName) === catKey('ค่ากาแฟ/เครื่องดื่ม')) return 'ร้านเครื่องดื่ม (โอนพร้อมเพย์)'
  return 'โอนให้บุคคล (พร้อมเพย์)'
}

/* ======================= slips ======================= */

interface Tlv {
  tag: string
  value: string
}
function parseTlv(s: string): Tlv[] | null {
  const out: Tlv[] = []
  let i = 0
  while (i < s.length) {
    const tag = s.slice(i, i + 2)
    const len = Number(s.slice(i + 2, i + 4))
    if (!/^\d{2}$/.test(tag) || !Number.isInteger(len) || i + 4 + len > s.length) return null
    out.push({ tag, value: s.slice(i + 4, i + 4 + len) })
    i += 4 + len
  }
  return out
}

/**
 * Thai bank slip "mini QR" (BOT slip-verification payload):
 * 00{len}[00 API-ID][01 sending bank][02 transaction ref] 51 02 TH 91 04 CRC
 */
export function parseSlipQr(payload: string): { transRef: string; bankCode: string | null } | null {
  const p = payload.trim()
  const top = parseTlv(p)
  const inner = top?.find((t) => t.tag === '00')
  const fields = inner ? parseTlv(inner.value) : null
  const ref = fields?.find((f) => f.tag === '02')?.value
  if (ref && /^[A-Za-z0-9]{8,64}$/.test(ref)) return { transRef: ref, bankCode: fields?.find((f) => f.tag === '01')?.value ?? null }
  // some apps encode the bare reference
  if (/^[A-Za-z0-9]{12,40}$/.test(p) && !/^0002|^000201/.test(p)) return { transRef: p, bankCode: null }
  return null
}

/** Some bank refs embed the date/time (hint only – the user still confirms). */
export function dateHintFromRef(ref: string, today: string): { date: string; time: string | null } | null {
  const scb = ref.match(/^(20\d{2})(\d{2})(\d{2})/)
  if (scb) {
    const d = mk(+scb[1], +scb[2], +scb[3])
    if (d) return { date: d, time: null }
  }
  // e.g. KBank "016 313 073615 …" → day-of-year 313, 07:36:15
  const k = ref.match(/^\d{3}(\d{3})([01]\d|2[0-3])([0-5]\d)[0-5]\d[A-Z]{3}/)
  if (k) {
    const doy = +k[1]
    let year = +today.slice(0, 4)
    const todayDoy = Math.round((Date.parse(today) - Date.parse(`${year}-01-01`)) / 86_400_000) + 1
    if (doy > todayDoy + 1) year -= 1
    if (doy < 1 || doy > 366) return null
    const date = addDays(`${year}-01-01`, doy - 1)
    if (!date.startsWith(String(year))) return null
    return { date, time: `${k[2]}:${k[3]}` }
  }
  return null
}

export interface SlipFields {
  date: string | null
  time: string | null
  amount: number | null
  payee: string | null
  ref: string | null
}

/** Pull the useful fields out of OCR text of a Thai banking slip. */
export function parseSlipText(raw: string): SlipFields {
  const text = raw.replace(/[|]/g, ' ').replace(/[ \t]+/g, ' ')
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean)

  let amount: number | null = null
  const amountLine = lines.find((l) => /(จำนวนเงิน|จำนวน|ยอดเงิน|ยอดชำระ|amount|total)/i.test(l) && /\d/.test(l) && !/ค่าธรรมเนียม|fee/i.test(l))
  const pick = (s: string) => {
    const nums = [...s.matchAll(/(\d{1,3}(?:,\d{3})+|\d+)(\.\d{2})/g)].map((m) => parseAmount(m[0])).filter((n): n is number => n !== null && n > 0)
    return nums.length ? nums[0] : null
  }
  if (amountLine) amount = pick(amountLine)
  if (amount === null) {
    const withBaht = [...text.matchAll(/((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})\s*(?:บาท|baht|thb|฿)/gi)].map((m) => parseAmount(m[1])).filter((n): n is number => n !== null && n > 0)
    amount = withBaht.length ? Math.max(...withBaht) : null
  }

  const refMatch =
    text.match(/(?:เลขที่รายการ|รหัสอ้างอิง|หมายเลขอ้างอิง|เลขอ้างอิง|อ้างอิง|ref(?:erence)?(?:\s*no\.?)?|transaction\s*(?:id|no\.?)|trans\.?\s*id)\s*[:：.]?\s*([A-Za-z0-9]{10,40})/i) ??
    text.match(/\b(\d{3}\d{3}\d{6}[A-Z]{3}\d{5})\b/)
  const ref = refMatch ? refMatch[1] : null

  let payee: string | null = null
  const toIdx = lines.findIndex((l) => /^(ไปยัง|ไป|ถึง|ผู้รับ(?:เงิน)?|to)\b\s*[:：]?/i.test(l))
  if (toIdx >= 0) {
    const sameLine = lines[toIdx].replace(/^(ไปยัง|ไป|ถึง|ผู้รับ(?:เงิน)?|to)\b\s*[:：]?\s*/i, '').trim()
    payee = sameLine || lines[toIdx + 1] || null
  } else {
    // typical layout: sender name … receiver name – take the 2nd "name-like" line
    const names = lines.filter((l) => PERSON_TITLE.test(l) || BUSINESS.test(l))
    payee = names[1] ?? names[0] ?? null
  }
  if (payee) payee = payee.replace(/(x{3,}|\*{3,}|[xX\-\d]{6,}).*$/i, '').trim() || null

  return { date: parseThaiDate(text), time: parseTime(text), amount, payee, ref }
}

/* ======================= CSV import (Google Sheets export) ======================= */

export function parseCSV(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  const s = text.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim()))
}

const HEADERS: Record<'date' | 'amount' | 'category' | 'merchant' | 'method' | 'note', RegExp> = {
  date: /^(วันที่|วัน|date|paidat|paid at)/i,
  amount: /^(ยอด|จำนวน|amount|baht)/i,
  category: /^(หมวด|category)/i,
  merchant: /^(ร้าน|รายละเอียด|รายการ|merchant|description|desc)/i,
  method: /^(วิธีจ่าย|ช่องทาง|payment|method)/i,
  note: /^(หมายเหตุ|โน้ต|note|memo)/i,
}

export interface ImportRow {
  line: number
  paidAt: string
  amount: number
  categoryName: string
  merchant: string
  paymentMethod: PaymentMethod | null
  note: string
  slipRef: string | null
  isFixed: boolean
}

export function normalizeMethod(s: string): PaymentMethod | null {
  const n = norm(s)
  if (!n) return null
  const direct = PAYMENT_METHODS.find((m) => catKey(m) === catKey(s))
  if (direct) return direct
  return METHOD_WORDS.find((m) => m.words.some((w) => n.includes(w)))?.method ?? null
}

/** Parse an exported expense sheet. Dates dd/mm/yyyy (ค.ศ. or พ.ศ.), notes may hold "07:36 น." and "อ้างอิง XXXX". */
export function parseExpenseCSV(text: string): { rows: ImportRow[]; errors: string[] } {
  const table = parseCSV(text)
  const errors: string[] = []
  if (table.length < 2) return { rows: [], errors: ['ไฟล์ไม่มีข้อมูล'] }
  const header = table[0].map((h) => h.trim())
  const col = Object.fromEntries(Object.entries(HEADERS).map(([k, re]) => [k, header.findIndex((h) => re.test(h))])) as Record<keyof typeof HEADERS, number>
  if (col.date < 0 || col.amount < 0) return { rows: [], errors: ['ไม่พบคอลัมน์ "วันที่" และ "ยอด" ในแถวแรก'] }
  const rows: ImportRow[] = []
  table.slice(1).forEach((r, i) => {
    const line = i + 2
    const get = (k: keyof typeof HEADERS) => (col[k] >= 0 ? (r[col[k]] ?? '').trim() : '')
    const date = parseThaiDate(get('date'))
    const amount = parseAmount(get('amount'))
    if (!date || amount === null || amount <= 0) {
      errors.push(`แถว ${line}: ${!date ? 'วันที่' : 'ยอด'}ไม่ถูกต้อง`)
      return
    }
    let note = get('note')
    const time = note.match(/(?:ประมาณ\s*)?\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*น\.?/)
    const ref = note.match(/อ้างอิง\s*[:：]?\s*([A-Za-z0-9]{8,64})/)
    note = note
      .replace(/(?:ประมาณ\s*)?\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*น\.?/, '')
      .replace(/อ้างอิง\s*[:：]?\s*[A-Za-z0-9]{8,64}/, '')
      .split('·')
      .map((x) => x.trim())
      .filter(Boolean)
      .join(' · ')
    rows.push({
      line,
      paidAt: time ? `${date}T${pad(+time[1])}:${time[2]}` : date,
      amount,
      categoryName: get('category'),
      merchant: get('merchant'),
      paymentMethod: normalizeMethod(get('method')),
      note,
      slipRef: ref ? ref[1] : null,
      isFixed: /รายจ่ายคงที่/.test(get('note')),
    })
  })
  return { rows, errors }
}
