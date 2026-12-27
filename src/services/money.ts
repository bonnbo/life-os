import { db } from '@/db/db'
import {
  ExpenseCategorySchema,
  ExpenseSchema,
  IncomeSchema,
  RecurringExpenseSchema,
  MoneySetupPackSchema,
  SEED_CATEGORIES,
  type Expense,
  type ExpenseCategory,
  type RecurringExpense,
} from '@/domain/money'
import { SettingsSchema } from '@/domain/schemas'
import { nowISO, today as todayFn } from '@/lib/date'
import { addMonthsYM, budgetImpact, catKey, dateInMonth, findCategory, monthOf, monthsBetween, parseExpenseCSV, sumBaht, type ImportRow } from '@/lib/money'
import { buildEntity, mergeEntity, NotFoundError, ValidationError } from './core'

export class DuplicateSlipError extends Error {
  existing: Expense
  constructor(existing: Expense) {
    super(`สลิปนี้บันทึกไปแล้ว (${existing.paidAt.slice(0, 10)} · ${existing.amount.toLocaleString()} บาท)`)
    this.name = 'DuplicateSlipError'
    this.existing = existing
  }
}

export async function getMoneySettings() {
  const s = SettingsSchema.parse((await db.settings.get('app')) ?? { id: 'app' })
  return s.money
}

/* ---------------- seed ---------------- */

/** Seed categories + fixed expenses once (never again, even if the user deletes them). */
export async function ensureMoneySeed() {
  await db.transaction('rw', db.settings, db.expenseCategories, db.recurringExpenses, async () => {
    const raw = await db.settings.get('app')
    const s = SettingsSchema.parse(raw ?? { id: 'app' })
    if (s.money.seeded) return
    if ((await db.expenseCategories.count()) === 0) {
      await db.expenseCategories.bulkAdd(SEED_CATEGORIES.map((c, i) => buildEntity(ExpenseCategorySchema, { id: `seed-cat-${i}`, name: c.name, icon: c.icon, monthlyBudget: 0, order: i })))
    }
    await db.settings.put({ ...(raw ?? s), money: { ...s.money, seeded: true } } as typeof s)
  })
}

/* ---------------- expenses ---------------- */

export type ExpenseInput = Partial<Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>> & { paidAt: string; amount: number; categoryId: string }

export interface SaveResult {
  expense: Expense
  /** budget alert caused by this save */
  alert: { kind: 'over' | 'warn'; category: ExpenseCategory; spent: number; budget: number } | null
}

async function categoryOrThrow(id: string) {
  const c = await db.expenseCategories.get(id)
  if (!c) throw new ValidationError({ categoryId: 'ไม่พบหมวดนี้' })
  return c
}

async function spentInCategoryMonth(categoryId: string, month: string, excludeId?: string) {
  const list = await db.expenses
    .where('paidAt')
    .between(`${month}-01`, `${month}-31T23:59`, true, true)
    .filter((e) => e.categoryId === categoryId && e.id !== excludeId)
    .toArray()
  return { spent: sumBaht(list.map((e) => e.amount)), count: list.length }
}

async function computeAlert(e: Expense, excludeId?: string): Promise<SaveResult['alert']> {
  const c = await db.expenseCategories.get(e.categoryId)
  if (!c) return null
  const { warnAt } = await getMoneySettings()
  const before = await spentInCategoryMonth(c.id, monthOf(e.paidAt), excludeId ?? e.id)
  const kind = budgetImpact(before.spent, e.amount, c.monthlyBudget, warnAt)
  return kind ? { kind, category: c, spent: sumBaht([before.spent, e.amount]), budget: c.monthlyBudget } : null
}

export async function findBySlipRef(ref: string) {
  return db.expenses.where('slipRef').equals(ref).first()
}

export async function addExpense(input: ExpenseInput): Promise<SaveResult> {
  const e = buildEntity(ExpenseSchema, input)
  await categoryOrThrow(e.categoryId)
  const alert = await computeAlert(e)
  await db.transaction('rw', db.expenses, async () => {
    if (e.slipRef) {
      const dup = await db.expenses.where('slipRef').equals(e.slipRef).first()
      if (dup) throw new DuplicateSlipError(dup)
    }
    await db.expenses.add(e)
  })
  return { expense: e, alert }
}

export async function updateExpense(id: string, patch: Partial<Expense>): Promise<SaveResult> {
  const prev = await db.expenses.get(id)
  if (!prev) throw new NotFoundError('รายการ')
  const next = mergeEntity(ExpenseSchema, prev, patch)
  await categoryOrThrow(next.categoryId)
  const alert = await computeAlert(next, id)
  await db.transaction('rw', db.expenses, async () => {
    if (next.slipRef && next.slipRef !== prev.slipRef) {
      const dup = await db.expenses.where('slipRef').equals(next.slipRef).first()
      if (dup && dup.id !== id) throw new DuplicateSlipError(dup)
    }
    await db.expenses.put(next)
  })
  return { expense: next, alert }
}

export async function deleteExpense(id: string) {
  await db.expenses.delete(id)
}

/** Change category / payment method of many expenses at once. Returns the previous rows (for undo). */
export async function bulkUpdateExpenses(ids: string[], patch: Pick<Partial<Expense>, 'categoryId' | 'paymentMethod'>): Promise<Expense[]> {
  if (patch.categoryId) await categoryOrThrow(patch.categoryId)
  return db.transaction('rw', db.expenses, async () => {
    const prev = (await db.expenses.bulkGet(ids)).filter((e): e is Expense => !!e)
    await db.expenses.bulkPut(prev.map((e) => mergeEntity(ExpenseSchema, e, patch)))
    return prev
  })
}

/** Delete many expenses. Returns the deleted rows (for undo). */
export async function bulkDeleteExpenses(ids: string[]): Promise<Expense[]> {
  return db.transaction('rw', db.expenses, async () => {
    const prev = (await db.expenses.bulkGet(ids)).filter((e): e is Expense => !!e)
    await db.expenses.bulkDelete(ids)
    return prev
  })
}

/** Put rows back exactly as they were (undo). */
export async function restoreExpenses(rows: Expense[]) {
  await db.expenses.bulkPut(rows)
}

/** Count of entries in a category this month (for per-month limits). */
export async function categoryUsage(categoryId: string, month: string, excludeId?: string) {
  return spentInCategoryMonth(categoryId, month, excludeId)
}

/* ---------------- income ---------------- */

export async function setIncome(month: string, amount: number | null, note = '') {
  await db.transaction('rw', db.incomes, async () => {
    const existing = await db.incomes.where('month').equals(month).first()
    if (amount === null) {
      if (existing) await db.incomes.delete(existing.id)
      return
    }
    const next = existing ? mergeEntity(IncomeSchema, existing, { amount, note }) : buildEntity(IncomeSchema, { month, amount, note })
    await db.incomes.put(next)
  })
}

/* ---------------- categories ---------------- */

export async function saveCategory(input: Partial<ExpenseCategory> & { name: string }) {
  const all = await db.expenseCategories.toArray()
  if (all.some((c) => c.id !== input.id && catKey(c.name) === catKey(input.name))) throw new ValidationError({ name: 'มีหมวดชื่อนี้แล้ว' })
  if (input.id) {
    const prev = await db.expenseCategories.get(input.id)
    if (!prev) throw new NotFoundError('หมวด')
    const next = mergeEntity(ExpenseCategorySchema, prev, input)
    await db.expenseCategories.put(next)
    return next
  }
  const c = buildEntity(ExpenseCategorySchema, { order: all.length, ...input })
  await db.expenseCategories.add(c)
  return c
}

/** Delete a category; its expenses / fixed items move to `moveTo`. */
export async function deleteCategory(id: string, moveTo: string) {
  if (id === moveTo) throw new ValidationError({ moveTo: 'เลือกหมวดอื่น' })
  await categoryOrThrow(moveTo)
  await db.transaction('rw', db.expenseCategories, db.expenses, db.recurringExpenses, async () => {
    await db.expenses.where('categoryId').equals(id).modify({ categoryId: moveTo })
    await db.recurringExpenses.filter((r) => r.categoryId === id).modify({ categoryId: moveTo })
    await db.expenseCategories.delete(id)
  })
}

/* ---------------- recurring (fixed) expenses ---------------- */

export async function saveRecurringExpense(input: Partial<RecurringExpense> & { name: string; amount: number; categoryId: string; dayOfMonth: number; startMonth: string }) {
  await categoryOrThrow(input.categoryId)
  let r: RecurringExpense
  if (input.id) {
    const prev = await db.recurringExpenses.get(input.id)
    if (!prev) throw new NotFoundError('รายจ่ายคงที่')
    r = mergeEntity(RecurringExpenseSchema, prev, input)
    await db.recurringExpenses.put(r)
  } else {
    r = buildEntity(RecurringExpenseSchema, input)
    await db.recurringExpenses.add(r)
  }
  await generateRecurringExpenses()
  return r
}

export async function deleteRecurringExpense(id: string) {
  // past generated entries stay (they were really paid); only the rule goes
  await db.transaction('rw', db.recurringExpenses, db.expenses, async () => {
    await db.expenses.where('recurringId').equals(id).modify({ recurringId: null })
    await db.recurringExpenses.delete(id)
  })
}

/**
 * On/after the 1st of each month, create that month's fixed expenses
 * (paidAt = dayOfMonth, clamped to month length). Missed months are
 * back-filled from the rule start; nothing is created twice – a month is
 * skipped if an entry is already linked, or an identical one (same name,
 * amount, month) exists, e.g. imported from the old sheet.
 */
export async function generateRecurringExpenses(ref: string = todayFn()): Promise<number> {
  const current = monthOf(ref)
  let created = 0
  await db.transaction('rw', db.recurringExpenses, db.expenses, async () => {
    const rules = await db.recurringExpenses.toArray()
    for (const r of rules) {
      if (!r.active) continue
      const from = r.generatedThrough ? addMonthsYM(r.generatedThrough, 1) : r.startMonth
      const to = r.endMonth && r.endMonth < current ? r.endMonth : current
      if (from > to) continue
      for (const m of monthsBetween(from, to)) {
        const inMonth = await db.expenses.where('paidAt').between(`${m}-01`, `${m}-31T23:59`, true, true).toArray()
        const exists = inMonth.some((e) => e.recurringId === r.id || (catKey(e.merchant) === catKey(r.name) && Math.round(e.amount * 100) === Math.round(r.amount * 100)))
        if (exists) {
          const twin = inMonth.find((e) => !e.recurringId && catKey(e.merchant) === catKey(r.name) && Math.round(e.amount * 100) === Math.round(r.amount * 100))
          if (twin) await db.expenses.update(twin.id, { recurringId: r.id, updatedAt: nowISO() })
          continue
        }
        await db.expenses.add(
          buildEntity(ExpenseSchema, {
            paidAt: dateInMonth(m, r.dayOfMonth),
            amount: r.amount,
            categoryId: r.categoryId,
            merchant: r.name,
            paymentMethod: r.paymentMethod,
            note: 'รายจ่ายคงที่',
            recurringId: r.id,
            source: 'recurring',
          }),
        )
        created++
      }
      await db.recurringExpenses.update(r.id, { generatedThrough: to })
    }
  })
  return created
}

/* ---------------- import from the old Google Sheet (CSV) ---------------- */

export interface ImportPlan {
  toAdd: (ImportRow & { categoryId: string })[]
  duplicates: ImportRow[]
  unknownCategories: string[]
}

export async function planImport(rows: ImportRow[]): Promise<ImportPlan> {
  const cats = await db.expenseCategories.toArray()
  const fallback = findCategory(cats, 'อื่นๆ') ?? cats[0]
  const existing = await db.expenses.toArray()
  // With a slip: the bank reference alone decides. Without: same date+time, amount and
  // merchant as an existing entry – counted, so two genuine identical rows both survive.
  const refs = new Set(existing.map((e) => e.slipRef).filter(Boolean))
  const sig = (paidAt: string, amount: number, merchant: string) => `${paidAt}|${Math.round(amount * 100)}|${catKey(merchant)}`
  const sigCount = new Map<string, number>()
  for (const e of existing) {
    if (e.slipRef) continue
    const k = sig(e.paidAt, e.amount, e.merchant)
    sigCount.set(k, (sigCount.get(k) ?? 0) + 1)
  }
  const unknown = new Set<string>()
  const toAdd: ImportPlan['toAdd'] = []
  const duplicates: ImportRow[] = []
  for (const r of rows) {
    let dup = false
    if (r.slipRef) dup = refs.has(r.slipRef)
    else {
      const k = sig(r.paidAt, r.amount, r.merchant)
      const n = sigCount.get(k) ?? 0
      if (n > 0) {
        dup = true
        sigCount.set(k, n - 1)
      }
    }
    if (dup) {
      duplicates.push(r)
      continue
    }
    const cat = findCategory(cats, r.categoryName)
    if (!cat && r.categoryName) unknown.add(r.categoryName)
    toAdd.push({ ...r, categoryId: (cat ?? fallback).id })
    if (r.slipRef) refs.add(r.slipRef)
  }
  return { toAdd, duplicates, unknownCategories: [...unknown] }
}

export async function commitImport(plan: ImportPlan) {
  const rules = await db.recurringExpenses.toArray()
  const items = plan.toAdd.map((r) => {
    const rule = rules.find((x) => catKey(x.name) === catKey(r.merchant) && Math.round(x.amount * 100) === Math.round(r.amount * 100))
    return buildEntity(ExpenseSchema, {
      paidAt: r.paidAt,
      amount: r.amount,
      categoryId: r.categoryId,
      merchant: r.merchant,
      paymentMethod: r.paymentMethod,
      note: r.note,
      slipRef: r.slipRef,
      recurringId: rule ? rule.id : null,
      source: 'import',
    })
  })
  await db.transaction('rw', db.expenses, async () => {
    await db.expenses.bulkAdd(items)
  })
  return items.length
}

/* ---------------- private setup pack ---------------- */

export interface SetupPackReport {
  categoriesUpdated: number
  categoriesCreated: number
  recurringAdded: number
  plan: ImportPlan | null
  errors: string[]
}

/**
 * Parse + validate a setup pack and work out what it would change (no writes).
 * Categories are matched by name; fixed expenses by name (never duplicated).
 */
export function parseSetupPack(text: string) {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new ValidationError({ _: 'ไฟล์ไม่ใช่ JSON ที่ถูกต้อง' })
  }
  const r = MoneySetupPackSchema.safeParse(raw)
  if (!r.success) throw new ValidationError({ _: 'ไฟล์นี้ไม่ใช่ไฟล์ตั้งค่าการเงินของ Life OS' })
  return r.data
}

export async function applySetupPack(pack: ReturnType<typeof parseSetupPack>): Promise<SetupPackReport> {
  const report: SetupPackReport = { categoriesUpdated: 0, categoriesCreated: 0, recurringAdded: 0, plan: null, errors: [] }
  await db.transaction('rw', [db.settings, db.expenseCategories, db.recurringExpenses], async () => {
    if (pack.baseIncome !== undefined || pack.surplusSaveRate !== undefined) {
      const raw = await db.settings.get('app')
      const s = SettingsSchema.parse(raw ?? { id: 'app' })
      await db.settings.put({ ...(raw ?? s), money: { ...s.money, ...(pack.baseIncome !== undefined && { baseIncome: pack.baseIncome }), ...(pack.surplusSaveRate !== undefined && { surplusSaveRate: pack.surplusSaveRate }) } } as typeof s)
    }
    const cats = await db.expenseCategories.toArray()
    for (const [i, c] of pack.categories.entries()) {
      const existing = cats.find((x) => catKey(x.name) === catKey(c.name))
      const patch = { monthlyBudget: c.monthlyBudget, maxPerMonth: c.maxPerMonth ?? null, maxPerTxn: c.maxPerTxn ?? null, ...(c.icon && { icon: c.icon }) }
      if (existing) {
        await db.expenseCategories.put(mergeEntity(ExpenseCategorySchema, existing, patch))
        report.categoriesUpdated++
      } else {
        const n = buildEntity(ExpenseCategorySchema, { name: c.name, order: cats.length + i, ...patch })
        await db.expenseCategories.add(n)
        cats.push(n)
        report.categoriesCreated++
      }
    }
    const rules = await db.recurringExpenses.toArray()
    for (const r of pack.recurring) {
      if (rules.some((x) => catKey(x.name) === catKey(r.name))) continue
      const cat = cats.find((x) => catKey(x.name) === catKey(r.category))
      if (!cat) {
        report.errors.push(`ไม่พบหมวด "${r.category}" สำหรับ ${r.name}`)
        continue
      }
      await db.recurringExpenses.add(buildEntity(RecurringExpenseSchema, { name: r.name, amount: r.amount, categoryId: cat.id, dayOfMonth: r.dayOfMonth, startMonth: r.startMonth, endMonth: r.endMonth ?? null }))
      report.recurringAdded++
    }
  })
  if (pack.expensesCsv) {
    const { rows, errors } = parseExpenseCSV(pack.expensesCsv)
    report.errors.push(...errors)
    // history first, so fixed expenses already paid are linked instead of duplicated
    report.plan = await planImport(rows)
    await commitImport(report.plan)
  }
  await generateRecurringExpenses()
  return report
}
