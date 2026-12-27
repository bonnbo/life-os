import { fmtBaht, type BudgetStatus } from '@/lib/money'

/** traffic-light budget colours: green = fine, yellow = getting close, red = over */
export const STATUS_COLOR: Record<BudgetStatus, string> = { ok: '#4f9a5e', warn: '#e0a92e', over: '#d4484c', none: 'var(--border-strong)' }
export const STATUS_BAR: Record<BudgetStatus, string> = { ok: 'bg-[#4f9a5e]', warn: 'bg-[#e0a92e]', over: 'bg-danger', none: 'bg-border-strong' }

/** "เหลืออีก 1,240 บาท" / "เกินงบ 300 บาท" / "ใช้ไป 450 บาท (ไม่มีงบ)" */
export function remainingText(r: { spent: number; budget: number; remaining: number }) {
  if (r.budget <= 0) return r.spent ? `ใช้ไป ${fmtBaht(r.spent)} บาท · ไม่ได้ตั้งงบ` : 'ยังไม่ได้ใช้'
  if (r.remaining < 0) return `เกินงบ ${fmtBaht(-r.remaining)} บาท`
  return `เหลืออีก ${fmtBaht(r.remaining)} บาท`
}
