import { useCallback } from 'react'
import { db } from '@/db/db'
import { useConfirm, useToast } from '@/components/feedback'
import { useApp } from '@/app/AppProvider'
import { fmtBaht, limitViolations, monthOf } from '@/lib/money'
import { addExpense, categoryUsage, deleteExpense, DuplicateSlipError, updateExpense, type ExpenseInput, type SaveResult } from '@/services/money'
import { notificationPermission, showDeviceNotification } from '@/features/notifications/deviceReminders'

/**
 * Save an expense applying every rule:
 *  - per-category limits (e.g. entertainment 2×/month, ≤ 800 each) → confirm first
 *  - duplicate slip → refuse with a clear message
 *  - budget crossing 80% / 100% → toast (+ device notification if enabled)
 * Returns the saved result, or null if cancelled / failed.
 */
export function useSaveExpense() {
  const toast = useToast()
  const confirm = useConfirm()
  const { settings } = useApp()

  return useCallback(
    async (input: ExpenseInput, editingId?: string): Promise<SaveResult | null> => {
      try {
        const cat = await db.expenseCategories.get(input.categoryId)
        if (cat && (cat.maxPerMonth !== null || cat.maxPerTxn !== null)) {
          const usage = await categoryUsage(cat.id, monthOf(input.paidAt), editingId)
          const problems = limitViolations(cat, usage.count, input.amount)
          if (problems.length) {
            const ok = await confirm({
              title: 'เกินกติกาที่ตั้งไว้',
              message: (
                <ul className="list-disc space-y-1 pl-4">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                  <li className="list-none pt-1 text-muted">ยังต้องการบันทึกไหม?</li>
                </ul>
              ),
              confirmLabel: 'บันทึกต่อ',
              danger: true,
            })
            if (!ok) return null
          }
        }
        const r = editingId ? await updateExpense(editingId, input) : await addExpense(input)
        const undo = editingId
          ? undefined
          : {
              label: 'เลิกทำ',
              onClick: () => void deleteExpense(r.expense.id).then(() => toast.info('ยกเลิกรายการแล้ว'), toast.error),
            }
        if (r.alert) {
          const pct = Math.round((r.alert.spent / r.alert.budget) * 100)
          const msg =
            r.alert.kind === 'over'
              ? `⚠️ ${r.alert.category.name} เกินงบแล้ว: ${fmtBaht(r.alert.spent)} / ${fmtBaht(r.alert.budget)} บาท`
              : `${r.alert.category.name} ใช้ไป ${pct}% ของงบแล้ว (${fmtBaht(r.alert.spent)} / ${fmtBaht(r.alert.budget)})`
          if (r.alert.kind === 'over') toast.error(msg)
          else toast.info(msg, undo)
          if (settings.deviceNotifications.enabled && notificationPermission() === 'granted') {
            showDeviceNotification({ id: `budget:${r.alert.category.id}:${monthOf(r.expense.paidAt)}:${r.alert.kind}`, title: r.alert.kind === 'over' ? 'เกินงบแล้ว' : 'ใกล้เต็มงบ', body: msg, url: './#/money' }).catch(() => undefined)
          }
        } else {
          toast.success(editingId ? 'บันทึกการแก้ไขแล้ว' : `บันทึก ${r.expense.merchant ? `${r.expense.merchant} ` : ''}${fmtBaht(r.expense.amount)} บาทแล้ว`, undo)
        }
        return r
      } catch (e) {
        if (e instanceof DuplicateSlipError) toast.error(e.message)
        else toast.error(e)
        throw e
      }
    },
    [toast, confirm, settings.deviceNotifications.enabled],
  )
}
