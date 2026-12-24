/**
 * "Life OS Inbox" – a Google Sheet in the user's Drive that Claude (e.g. via
 * Cowork / the Google Sheets connector) or the user can append rows to.
 * Each sync reads new rows, creates tasks / expenses / notes / workouts /
 * groceries, and writes a status back into column I.
 *
 * The sheet is created by this app, so the `drive.file` scope is enough.
 * Entity ids are derived from the row, so two devices importing the same
 * row converge to one record.
 */
import { db } from '@/db/db'
import { createTask } from '@/services/tasks'
import { createNote } from '@/services/notes'
import { addExpense } from '@/services/money'
import { createGrocery, createWorkout } from '@/services/life'
import { upsertHealthLog } from '@/services/health'
import { formatDateTime, nowISO, today } from '@/lib/date'
import { errorMessage } from '@/lib/utils'
import { AuthExpiredError, forgetToken } from './google'
import { INBOX_HEADERS, STATUS_COL, inboxId, parseInboxRow, type ParsedRow } from './inboxParse'

const API = 'https://sheets.googleapis.com/v4/spreadsheets'
export const INBOX_TAB = 'Inbox'
const HELP_TAB = 'วิธีใช้'

export const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`

export class SheetsApiDisabledError extends Error {
  constructor() {
    super('ยังไม่ได้เปิด Google Sheets API ใน Google Cloud project (เปิดครั้งเดียวที่ APIs & Services → Library → Google Sheets API → Enable)')
  }
}

async function sheets(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } })
  if (res.status === 401) {
    forgetToken()
    throw new AuthExpiredError()
  }
  if (!res.ok) {
    let msg = ''
    try {
      const j = (await res.json()) as { error?: { message?: string; status?: string } }
      msg = j.error?.message ?? ''
    } catch {
      /* ignore */
    }
    if (res.status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(msg)) throw new SheetsApiDisabledError()
    if (res.status === 403 && /insufficient|scope/i.test(msg)) {
      forgetToken()
      throw new AuthExpiredError()
    }
    if (res.status === 404) throw new Error('ไม่พบ Inbox Sheet (ถูกลบหรือย้ายไปถังขยะ?) สร้างใหม่ได้ในหน้า Settings')
    throw new Error(`Google Sheets error ${res.status}${msg ? `: ${msg}` : ''}`)
  }
  return res.json() as Promise<Record<string, unknown>>
}

const HELP_ROWS: string[][] = [
  ['Life OS Inbox – วิธีใช้'],
  ['เพิ่ม 1 แถวในแท็บ "Inbox" = 1 รายการ แอป Life OS จะดึงเข้าเองตอนซิงค์ (เปิดแอป / ทุก 3 นาที / กดไอคอนเมฆ) แล้วเขียนผลลงคอลัมน์ "สถานะ"'],
  ['ห้ามกรอกคอลัมน์ "สถานะ" เอง · ถ้าขึ้น ❌ ให้แก้แถวนั้นแล้วลบข้อความในช่องสถานะ แอปจะลองใหม่'],
  [''],
  ['ประเภท', 'รายการ (B)', 'วันที่ (C)', 'เวลา (D)', 'จำนวน (E)', 'หมวด (F)', 'G', 'หมายเหตุ (H)'],
  ['งาน', 'ชื่องาน', 'ว่าง = ไม่กำหนดวัน', 'เวลาเริ่ม', '-', 'หมวดงาน เช่น งาน, ส่วนตัว', 'ความสำคัญ: สูง / กลาง / ต่ำ', 'รายละเอียด'],
  ['รายจ่าย', 'ร้าน/รายการ เช่น กาแฟ', 'ว่าง = วันนี้', 'เวลาจ่าย', 'ยอดเงิน (บาท) *จำเป็น', 'หมวด เช่น ค่าอาหาร (ว่าง = เดาให้)', 'วิธีจ่าย: เงินสด / โอน / เครดิต / เดบิต / wallet', 'หมายเหตุ'],
  ['โน้ต / ไอเดีย', 'หัวข้อ', 'ว่าง = วันนี้', '-', '-', 'หมวด', '-', 'เนื้อหา'],
  ['ออกกำลังกาย', 'ประเภท เช่น วิ่ง, ยิม', 'ว่าง = วันนี้', 'เวลา', 'จำนวนนาที *จำเป็น', '-', 'ความหนัก: เบา / กลาง / หนัก', 'หมายเหตุ'],
  ['ซื้อของ', 'ชื่อของ', '-', '-', 'จำนวน เช่น 2 แพ็ค', 'แผนก เช่น ผักผลไม้', '-', '-'],
  ['อารมณ์', '1–5 หรือ 😫 😔 😐 🙂 🤩 หรือ แย่มาก / ไม่ค่อยดี / เฉยๆ / ดี / ดีมาก', 'ว่าง = วันนี้', '-', '-', '-', '-', 'เพราะอะไร (สั้น ๆ)'],
  [''],
  ['รูปแบบวันที่: 2026-12-31 หรือ 31/12/2026 หรือ 31/12/2569 หรือ วันนี้ / พรุ่งนี้ / เมื่อวาน · เวลา: 09:30'],
  ['ตัวอย่างคำสั่งให้ Claude: "เพิ่มงาน เปิด PO วัตถุดิบล็อตใหม่ วันพฤหัสนี้ 10 โมง สำคัญสูง ลงชีต Life OS Inbox"'],
]

/** Create the inbox spreadsheet (header + help tab). Returns its id. */
export async function createInboxSheet(token: string): Promise<string> {
  const created = (await sheets(token, API, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: 'Life OS Inbox', locale: 'en_GB', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Bangkok' },
      sheets: [
        { properties: { sheetId: 0, title: INBOX_TAB, gridProperties: { frozenRowCount: 1, columnCount: 9 } } },
        { properties: { sheetId: 1, title: HELP_TAB } },
      ],
    }),
  })) as { spreadsheetId: string }
  const id = created.spreadsheetId
  await sheets(token, `${API}/${id}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: [
        { range: `${INBOX_TAB}!A1:I1`, values: [INBOX_HEADERS] },
        { range: `${HELP_TAB}!A1`, values: HELP_ROWS },
      ],
    }),
  })
  // cosmetics: bold header, widths, a type dropdown (failures here are harmless)
  await sheets(token, `${API}/${id}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        { repeatCell: { range: { sheetId: 0, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.94, green: 0.92, blue: 0.9 } } }, fields: 'userEnteredFormat(textFormat,backgroundColor)' } },
        { updateDimensionProperties: { range: { sheetId: 0, dimension: 'COLUMNS', startIndex: 1, endIndex: 2 }, properties: { pixelSize: 260 }, fields: 'pixelSize' } },
        { updateDimensionProperties: { range: { sheetId: 0, dimension: 'COLUMNS', startIndex: 8, endIndex: 9 }, properties: { pixelSize: 240 }, fields: 'pixelSize' } },
        { updateDimensionProperties: { range: { sheetId: 1, dimension: 'COLUMNS', startIndex: 0, endIndex: 8 }, properties: { pixelSize: 170 }, fields: 'pixelSize' } },
        { repeatCell: { range: { sheetId: 1, startRowIndex: 4, endRowIndex: 5 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat' } },
        {
          setDataValidation: {
            range: { sheetId: 0, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 },
            rule: { condition: { type: 'ONE_OF_LIST', values: ['งาน', 'รายจ่าย', 'โน้ต', 'ไอเดีย', 'ออกกำลังกาย', 'ซื้อของ', 'อารมณ์'].map((v) => ({ userEnteredValue: v })) }, strict: false, showCustomUi: true },
          },
        },
      ],
    }),
  }).catch((e) => console.warn('inbox formatting failed', e))
  return id
}

export interface InboxResult {
  imported: number
  failed: number
}

async function exists(row: ParsedRow, id: string) {
  if (row.kind === 'mood') return false // upsert per day – safe to apply again
  const table = { task: db.tasks, expense: db.expenses, note: db.notes, idea: db.notes, workout: db.workouts, grocery: db.groceryItems }[row.kind]
  return !!(await table.get(id))
}

/** buildEntity keeps a caller-supplied id; the input types just don't advertise it */
async function create(row: ParsedRow, id: string) {
  switch (row.kind) {
    case 'task': {
      const input = { id, ...row.data }
      return createTask(input)
    }
    case 'expense': {
      const input = { id, ...row.data }
      return addExpense(input)
    }
    case 'note':
    case 'idea': {
      const input = { id, ...row.data, tags: ['claude'] }
      return createNote(input)
    }
    case 'workout': {
      const input = { id, ...row.data }
      return createWorkout(input)
    }
    case 'grocery': {
      const input = { id, ...row.data }
      return createGrocery(input)
    }
    case 'mood':
      return upsertHealthLog(row.data.date, { mood: row.data.mood, moodNote: row.data.moodNote })
  }
}

/** Read new rows, create entities, write statuses. */
export async function processInbox(token: string, sheetId: string): Promise<InboxResult> {
  const range = encodeURIComponent(`${INBOX_TAB}!A2:I`)
  const res = (await sheets(token, `${API}/${sheetId}/values/${range}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`)) as { values?: unknown[][] }
  const rows = res.values ?? []
  if (!rows.length) return { imported: 0, failed: 0 }
  const categories = await db.expenseCategories.toArray()
  const ctx = { today: today(), categories }
  const updates: { range: string; values: string[][] }[] = []
  let imported = 0
  let failed = 0
  const stamp = formatDateTime(nowISO())
  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i]
    const rowNumber = i + 2
    const r = parseInboxRow(cells, ctx)
    if (r.ok === 'skip') continue
    let status: string
    if (r.ok === false) {
      status = `❌ ${r.error}`
      failed++
    } else {
      const id = inboxId(rowNumber, cells)
      try {
        if (!(await exists(r.row, id))) await create(r.row, id)
        status = `✅ นำเข้าแล้ว · ${stamp}`
        imported++
      } catch (e) {
        status = `❌ ${errorMessage(e)}`
        failed++
      }
    }
    updates.push({ range: `${INBOX_TAB}!${STATUS_COL}${rowNumber}`, values: [[status]] })
  }
  if (updates.length) {
    await sheets(token, `${API}/${sheetId}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ valueInputOption: 'RAW', data: updates }),
    })
  }
  return { imported, failed }
}
