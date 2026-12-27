import { describe, expect, it } from 'vitest'
import type { Expense } from '@/domain/money'
import { frequentItems, lastUsed } from './money'

const e = (merchant: string, amount: number, paidAt: string, extra: Partial<Expense> = {}) =>
  ({ merchant, amount, paidAt, categoryId: 'food', paymentMethod: null, source: 'quick', createdAt: `${paidAt}T00:00:00Z`, ...extra }) as Expense

describe('frequentItems', () => {
  const h = [
    e('ข้าวเที่ยง', 60, '2026-12-20'),
    e('ข้าวเที่ยง', 60, '2026-12-21', { paymentMethod: 'เงินสด' }),
    e('ข้าวเที่ยง', 60, '2026-12-22', { paymentMethod: 'โอน/พร้อมเพย์' }),
    e('BTS', 29, '2026-12-21', { categoryId: 'travel' }),
    e('bts', 29, '2026-12-23', { categoryId: 'travel' }),
    e('ร้านใหม่', 120, '2026-12-23'),
    e('ข้าวเที่ยง', 60, '2026-08-01'),
  ]
  it('ranks repeated merchant+amount combos and keeps the latest payment method', () => {
    const r = frequentItems(h, { since: '2026-12-01' })
    expect(r.map((x) => [x.text, x.count])).toEqual([
      ['ข้าวเที่ยง 60', 3],
      ['bts 29', 2],
    ])
    expect(r[0].paymentMethod).toBe('โอน/พร้อมเพย์')
  })
  it('respects the limit and min count', () => {
    expect(frequentItems(h, { since: '2026-12-01', limit: 1 })).toHaveLength(1)
    expect(frequentItems(h, { since: '2026-12-01', minCount: 1 })).toHaveLength(3)
  })
})

describe('lastUsed', () => {
  it('takes the newest hand-entered expense, ignoring recurring / slip rows', () => {
    const h = [e('a', 1, '2026-12-20', { categoryId: 'x', paymentMethod: 'เงินสด' }), e('b', 1, '2026-12-25', { categoryId: 'rent', source: 'recurring' })]
    expect(lastUsed(h)).toEqual({ categoryId: 'x', paymentMethod: 'เงินสด' })
    expect(lastUsed([])).toBeNull()
  })
})
