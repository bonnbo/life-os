/**
 * Parse rows of the "Life OS Inbox" Google Sheet into app entities (pure, unit tested).
 *
 * Columns: A ประเภท · B รายการ · C วันที่ · D เวลา · E จำนวน · F หมวด ·
 *          G ความสำคัญ/วิธีจ่าย/ความหนัก · H หมายเหตุ · I สถานะ (written by the app)
 */
import { addDays } from '@/lib/date'
import { findCategory, guessCategoryName } from '@/lib/money'
import { PAYMENT_METHODS, type ExpenseCategory, type PaymentMethod } from '@/domain/money'

export const INBOX_HEADERS = ['ประเภท', 'รายการ', 'วันที่', 'เวลา', 'จำนวน', 'หมวด', 'ความสำคัญ / วิธีจ่าย', 'หมายเหตุ', 'สถานะ (แอปกรอกเอง)'] as const
export const STATUS_COL = 'I'

export type InboxKind = 'task' | 'expense' | 'note' | 'idea' | 'workout' | 'grocery' | 'mood'

const KIND_WORDS: Record<InboxKind, string[]> = {
  task: ['งาน', 'task', 'todo', 'to-do', 'สิ่งที่ต้องทำ'],
  expense: ['รายจ่าย', 'จ่าย', 'expense', 'ค่าใช้จ่าย'],
  note: ['โน้ต', 'โน๊ต', 'note', 'บันทึก'],
  idea: ['ไอเดีย', 'idea'],
  workout: ['ออกกำลังกาย', 'ออกกำลัง', 'workout', 'exercise', 'fitness'],
  grocery: ['ซื้อของ', 'ของต้องซื้อ', 'grocery', 'groceries', 'shopping'],
  mood: ['อารมณ์', 'mood', 'ความรู้สึก', 'มู้ด'],
}

export type ParsedRow =
  | { kind: 'task'; data: { title: string; date: string | null; startTime: string | null; priority: 'high' | 'medium' | 'low'; category: string; notes: string } }
  | { kind: 'expense'; data: { paidAt: string; amount: number; categoryId: string; merchant: string; paymentMethod: PaymentMethod | null; note: string; source: 'import' } }
  | { kind: 'note' | 'idea'; data: { title: string; content: string; type: 'note' | 'idea'; category: string; date: string } }
  | { kind: 'workout'; data: { date: string; time: string | null; type: string; minutes: number; intensity: 'easy' | 'moderate' | 'hard'; notes: string } }
  | { kind: 'grocery'; data: { name: string; qty: string; section: string } }
  | { kind: 'mood'; data: { date: string; mood: number; moodNote: string } }

export type RowResult = { ok: true; row: ParsedRow } | { ok: false; error: string } | { ok: 'skip' }

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v)).trim()
const norm = (v: unknown) => str(v).toLowerCase()

export function parseKind(v: unknown): InboxKind | null {
  const n = norm(v)
  if (!n) return null
  for (const [k, words] of Object.entries(KIND_WORDS) as [InboxKind, string[]][]) if (words.includes(n)) return k
  return null
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Sheets serial day → YYYY-MM-DD (epoch 1899-12-30, UTC) */
function serialToDate(n: number): string {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86_400_000)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

function validYMD(y: number, m: number, d: number): string | null {
  if (y > 2400) y -= 543 // Buddhist era
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCMonth() !== m - 1) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/** Returns a date, null when empty, or undefined when unreadable. */
export function parseDate(v: unknown, today: string): string | null | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v > 20000 && v < 80000 ? serialToDate(v) : undefined
  const s = norm(v)
  if (!s) return null
  const rel: Record<string, number> = { วันนี้: 0, today: 0, พรุ่งนี้: 1, tomorrow: 1, มะรืน: 2, มะรืนนี้: 2, เมื่อวาน: -1, yesterday: -1 }
  if (s in rel) return addDays(today, rel[s])
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return validYMD(+m[1], +m[2], +m[3]) ?? undefined
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (m) {
    let y = +m[3]
    if (y < 100) y += y >= 60 ? 2500 : 2000 // 2-digit: 69 → 2569 BE (→ 2026), 26 → 2026
    return validYMD(y, +m[2], +m[1]) ?? undefined
  }
  return undefined
}

/** Returns HH:mm, null when empty, or undefined when unreadable. */
export function parseTime(v: unknown): string | null | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) {
    const frac = v % 1
    if (v >= 1 && frac === 0) return undefined
    const mins = Math.round(frac * 1440) % 1440
    return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`
  }
  const s = norm(v).replace(/\s*(น\.|นาฬิกา)$/, '')
  if (!s) return null
  const m = s.match(/^(\d{1,2})(?:[:.](\d{2}))?$/)
  if (!m) return undefined
  const h = +m[1]
  const mm = m[2] ? +m[2] : 0
  if (h > 23 || mm > 59) return undefined
  return `${pad(h)}:${pad(mm)}`
}

function parseNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  const s = str(v).replace(/[,฿\s]|บาท|นาที|min(s|utes)?/gi, '')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function priority(v: unknown): 'high' | 'medium' | 'low' {
  const n = norm(v)
  if (['สูง', 'ด่วน', 'สำคัญ', 'สำคัญมาก', 'high', 'urgent'].includes(n)) return 'high'
  if (['ต่ำ', 'น้อย', 'low'].includes(n)) return 'low'
  return 'medium'
}

function intensity(v: unknown): 'easy' | 'moderate' | 'hard' {
  const n = norm(v)
  if (['เบา', 'ง่าย', 'easy', 'light'].includes(n)) return 'easy'
  if (['หนัก', 'hard', 'intense'].includes(n)) return 'hard'
  return 'moderate'
}

function payment(v: unknown): PaymentMethod | null {
  const n = norm(v)
  if (!n) return null
  const exact = PAYMENT_METHODS.find((m) => m.toLowerCase() === n)
  if (exact) return exact
  if (['สด', 'cash'].includes(n)) return 'เงินสด'
  if (['โอน', 'พร้อมเพย์', 'promptpay', 'qr'].includes(n)) return 'โอน/พร้อมเพย์'
  if (['เครดิต', 'credit'].includes(n)) return 'บัตรเครดิต'
  if (['เดบิต', 'debit'].includes(n)) return 'บัตรเดบิต'
  if (['wallet', 'ewallet', 'truemoney'].includes(n)) return 'e-Wallet'
  return null
}

export interface ParseCtx {
  today: string
  categories: ExpenseCategory[]
}

export function parseInboxRow(cells: unknown[], ctx: ParseCtx): RowResult {
  const [a, b, c, d, e, f, g, h, status] = cells
  if (!str(a) && !str(b)) return { ok: 'skip' }
  if (str(status)) return { ok: 'skip' } // already handled (or failed – clear the cell to retry)
  const kind = parseKind(a)
  if (!kind) return { ok: false, error: `ไม่รู้จักประเภท "${str(a)}" (ใช้: งาน, รายจ่าย, โน้ต, ไอเดีย, ออกกำลังกาย, ซื้อของ, อารมณ์)` }
  const text = str(b)
  if (!text) return { ok: false, error: 'ช่อง "รายการ" ว่าง' }
  const date = parseDate(c, ctx.today)
  if (date === undefined) return { ok: false, error: `อ่านวันที่ "${str(c)}" ไม่ได้ (ใช้ 2026-12-31 หรือ 31/12/2026)` }
  const time = parseTime(d)
  if (time === undefined) return { ok: false, error: `อ่านเวลา "${str(d)}" ไม่ได้ (ใช้ 09:30)` }
  const note = str(h)

  switch (kind) {
    case 'task':
      return { ok: true, row: { kind, data: { title: text.slice(0, 200), date, startTime: date ? time : null, priority: priority(g), category: str(f).slice(0, 40), notes: note } } }
    case 'expense': {
      const amount = parseNumber(e)
      if (!amount || amount <= 0) return { ok: false, error: 'รายจ่ายต้องมี "จำนวน" (บาท) มากกว่า 0' }
      const cat = findCategory(ctx.categories, str(f)) ?? findCategory(ctx.categories, guessCategoryName(`${text} ${note}`)) ?? findCategory(ctx.categories, 'อื่นๆ') ?? ctx.categories[0]
      if (!cat) return { ok: false, error: 'ยังไม่มีหมวดรายจ่ายในแอป' }
      const day = date ?? ctx.today
      return { ok: true, row: { kind, data: { paidAt: time ? `${day}T${time}` : day, amount: Math.round(amount * 100) / 100, categoryId: cat.id, merchant: text.slice(0, 120), paymentMethod: payment(g), note: note.slice(0, 500), source: 'import' } } }
    }
    case 'note':
    case 'idea':
      return { ok: true, row: { kind, data: { title: text.slice(0, 200), content: note, type: kind, category: str(f).slice(0, 40), date: date ?? ctx.today } } }
    case 'workout': {
      const minutes = parseNumber(e)
      if (!minutes || minutes < 1) return { ok: false, error: 'ออกกำลังกายต้องมี "จำนวน" (นาที)' }
      return { ok: true, row: { kind, data: { date: date ?? ctx.today, time, type: text.slice(0, 40), minutes: Math.min(1440, Math.round(minutes)), intensity: intensity(g), notes: note.slice(0, 500) } } }
    }
    case 'grocery':
      return { ok: true, row: { kind, data: { name: text.slice(0, 80), qty: str(e).slice(0, 30), section: str(f).slice(0, 30) } } }
    case 'mood': {
      const mood = parseMood(text) ?? parseMood(e)
      if (!mood) return { ok: false, error: `อ่านอารมณ์ "${text}" ไม่ได้ (ใช้ 1–5, 😫 😔 😐 🙂 🤩 หรือ แย่มาก / ไม่ค่อยดี / เฉยๆ / ดี / ดีมาก)` }
      return { ok: true, row: { kind, data: { date: date ?? ctx.today, mood, moodNote: note.slice(0, 200) } } }
    }
  }
}

const MOOD_WORDS: [number, string[]][] = [
  [1, ['😫', '😭', '😢', '😡', 'แย่มาก', 'แย่สุด', 'awful', 'terrible']],
  [2, ['😔', '😕', '🙁', '😞', 'ไม่ค่อยดี', 'แย่', 'เศร้า', 'เหนื่อย', 'bad', 'sad']],
  [3, ['😐', '😶', 'เฉยๆ', 'เฉย ๆ', 'ปกติ', 'ธรรมดา', 'ok', 'okay', 'meh']],
  [4, ['🙂', '😊', 'ดี', 'good', 'happy']],
  [5, ['🤩', '😄', '😁', '🥳', 'ดีมาก', 'สุดยอด', 'ดีสุด', 'great', 'awesome']],
]

/** 1–5 from a number, an emoji or a Thai / English word. */
export function parseMood(v: unknown): number | null {
  const n = norm(v).replace(/\ufe0f/g, '')
  if (!n) return null
  if (/^[1-5](\.0+)?$/.test(n)) return Number(n[0])
  for (const [m, words] of MOOD_WORDS) if (words.some((w) => w.replace(/\ufe0f/g, '') === n)) return m
  return null
}

/** Stable id for the entity created from a sheet row (same on every device). */
export function inboxId(rowNumber: number, cells: unknown[]): string {
  // Sheets trims trailing empty cells, so pad to a fixed width (status column excluded)
  const s = `${rowNumber}|${Array.from({ length: 8 }, (_, i) => str(cells[i])).join('|')}`
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  let h2 = 0x9e3779b9
  for (let i = s.length - 1; i >= 0; i--) {
    h2 ^= s.charCodeAt(i)
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  return `inbox-${h.toString(36)}${h2.toString(36)}`
}
