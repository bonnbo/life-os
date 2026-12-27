/**
 * Money module – expenses, budget categories, income, recurring expenses.
 *
 * Amounts are baht with up to 2 decimals; all sums go through satang
 * integers (lib/money.ts) so totals never drift.
 * `paidAt` is the Bangkok wall-clock time the money was paid:
 * "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" (the date the money left, not the date of use).
 */
import { z } from 'zod'
import { isLocalDate } from '@/lib/date'

const iso = z.string().min(10)
const base = { id: z.string().min(1), createdAt: iso, updatedAt: iso }
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'เดือนไม่ถูกต้อง (YYYY-MM)')
const baht = z
  .number({ message: 'กรุณาใส่จำนวนเงิน' })
  .finite()
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, 'ทศนิยมได้ไม่เกิน 2 ตำแหน่ง')

export const PAYMENT_METHODS = ['เงินสด', 'โอน/พร้อมเพย์', 'บัตรเครดิต', 'บัตรเดบิต', 'e-Wallet'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const EXPENSE_SOURCES = ['manual', 'quick', 'slip', 'recurring', 'import'] as const

export const PAID_AT_RE = /^(\d{4}-\d{2}-\d{2})(T([01]\d|2[0-3]):[0-5]\d)?$/
export const paidAtSchema = z
  .string()
  .regex(PAID_AT_RE, 'วันเวลาไม่ถูกต้อง')
  .refine((s) => isLocalDate(s.slice(0, 10)), 'วันที่ไม่ถูกต้อง')

export const ExpenseCategorySchema = z.object({
  ...base,
  name: z.string().trim().min(1, 'กรุณาใส่ชื่อหมวด').max(40),
  monthlyBudget: baht.min(0, 'งบต้องไม่ติดลบ').max(10_000_000).default(0),
  /** optional usage limits, e.g. entertainment: 2 times / month, max 800 per time */
  maxPerMonth: z.number().int().min(1).max(100).nullable().default(null),
  maxPerTxn: baht.positive().nullable().default(null),
  icon: z.string().max(8).default(''),
  order: z.number().default(0),
})
export type ExpenseCategory = z.infer<typeof ExpenseCategorySchema>

export const ExpenseSchema = z.object({
  ...base,
  paidAt: paidAtSchema,
  amount: baht.positive('ยอดต้องมากกว่า 0').max(10_000_000, 'ยอดสูงเกินไป'),
  categoryId: z.string().min(1, 'กรุณาเลือกหมวด'),
  merchant: z.string().trim().max(120).default(''),
  paymentMethod: z.enum(PAYMENT_METHODS).nullable().default(null),
  note: z.string().trim().max(500).default(''),
  /** bank transaction reference from the slip – unique, prevents double entry */
  slipRef: z.string().trim().min(6).max(64).nullable().default(null),
  recurringId: z.string().nullable().default(null),
  source: z.enum(EXPENSE_SOURCES).default('manual'),
})
export type Expense = z.infer<typeof ExpenseSchema>

export const IncomeSchema = z.object({
  ...base,
  month,
  amount: baht.min(0).max(100_000_000),
  note: z.string().trim().max(300).default(''),
})
export type Income = z.infer<typeof IncomeSchema>

export const RecurringExpenseSchema = z
  .object({
    ...base,
    name: z.string().trim().min(1, 'กรุณาใส่ชื่อ').max(120),
    amount: baht.positive('ยอดต้องมากกว่า 0').max(10_000_000),
    categoryId: z.string().min(1, 'กรุณาเลือกหมวด'),
    dayOfMonth: z.number().int().min(1, '1–31').max(31, '1–31'),
    startMonth: month,
    /** inclusive last month, e.g. "2027-01" */
    endMonth: month.nullable().default(null),
    paymentMethod: z.enum(PAYMENT_METHODS).nullable().default(null),
    active: z.boolean().default(true),
    /** last month already generated */
    generatedThrough: month.nullable().default(null),
  })
  .superRefine((r, ctx) => {
    if (r.endMonth && r.endMonth < r.startMonth) ctx.addIssue({ code: 'custom', path: ['endMonth'], message: 'เดือนสิ้นสุดต้องไม่ก่อนเดือนเริ่ม' })
  })
export type RecurringExpense = z.infer<typeof RecurringExpenseSchema>

export const MoneySettingsSchema = z
  .object({
    /** fixed income base used for planning (income varies month to month) */
    baseIncome: baht.min(0).default(0),
    /** share of income above the base that should go to savings */
    surplusSaveRate: z.number().min(0).max(1).default(0.7),
    /** warn when a category reaches this share of its budget */
    warnAt: z.number().min(0.1).max(1).default(0.8),
    seeded: z.boolean().default(false),
    /** one-tap shortcuts typed like quick entry, e.g. "ข้าวเที่ยง 60", "BTS 29 โอน" */
    quickPresets: z.array(z.string().trim().min(1).max(60)).max(16).default([]),
  })
  .default({ baseIncome: 0, surplusSaveRate: 0.7, warnAt: 0.8, seeded: false, quickPresets: [] })
export type MoneySettings = z.infer<typeof MoneySettingsSchema>

/* ---------------- Seed ----------------
 * Generic categories only – budgets start at 0. Personal budgets, limits and
 * fixed expenses are NOT in the source code (the repo is public); they come
 * from a private "money setup pack" the user imports (see MoneySetupPackSchema).
 */
export const SEED_CATEGORIES: { name: string; icon: string }[] = [
  { name: 'ค่าอาหาร', icon: '🍚' },
  { name: 'ค่ากาแฟ/เครื่องดื่ม', icon: '☕' },
  { name: 'ค่าเดินทาง/น้ำมัน', icon: '🚆' },
  { name: 'บิล/สาธารณูปโภค', icon: '🧾' },
  { name: 'ค่าบ้าน/ที่พัก', icon: '🏠' },
  { name: 'ของใช้/ช้อปปิ้ง', icon: '🛍️' },
  { name: 'สุขภาพ/ยา', icon: '💊' },
  { name: 'บันเทิง/พักผ่อน', icon: '🎬' },
  { name: 'ครอบครัว/ของฝาก', icon: '🎁' },
  { name: 'ผ่อน/หนี้สิน', icon: '💳' },
  { name: 'ออม/ลงทุน', icon: '🐷' },
  { name: 'อื่นๆ', icon: '📦' },
]

/** Private setup file: budgets, limits, fixed expenses, planning base and history. */
export const MoneySetupPackSchema = z.object({
  type: z.literal('life-os-money-setup'),
  version: z.literal(1),
  baseIncome: baht.min(0).optional(),
  surplusSaveRate: z.number().min(0).max(1).optional(),
  categories: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        monthlyBudget: baht.min(0),
        icon: z.string().max(8).optional(),
        maxPerMonth: z.number().int().min(1).nullable().optional(),
        maxPerTxn: baht.positive().nullable().optional(),
      }),
    )
    .default([]),
  recurring: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        amount: baht.positive(),
        category: z.string().min(1),
        dayOfMonth: z.number().int().min(1).max(31),
        startMonth: month,
        endMonth: month.nullable().optional(),
      }),
    )
    .default([]),
  /** history rows, same columns as the old Google Sheet */
  expensesCsv: z.string().max(5_000_000).optional(),
})
export type MoneySetupPack = z.infer<typeof MoneySetupPackSchema>
