import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, Brain, CornerDownLeft, ListTodo, Plus, Repeat, Search, Target, Wallet } from 'lucide-react'
import { db } from '@/db/db'
import { NAV } from './nav'
import { useDialogs } from './DialogProvider'
import { NOTE_TYPE_LABEL, STATUS_LABEL } from '@/domain/labels'
import { cn, norm } from '@/lib/utils'
import { relativeDay } from '@/lib/date'

interface Result {
  id: string
  group: string
  title: string
  subtitle?: string
  icon: React.ReactNode
  run: () => void
}

export function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null
  return createPortal(<SearchPanel onClose={onClose} />, document.body)
}

function SearchPanel({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const dialogs = useDialogs()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const data = useLiveQuery(async () => {
    const [tasks, goals, habits, notes, expenses] = await Promise.all([db.tasks.toArray(), db.goals.toArray(), db.habits.toArray(), db.notes.toArray(), db.expenses.orderBy('paidAt').reverse().limit(2000).toArray()])
    return { tasks, goals, habits, notes, expenses }
  }, [])

  const results = useMemo<Result[]>(() => {
    const term = norm(q)
    const go = (to: string) => () => {
      navigate(to)
      onClose()
    }
    const act = (fn: () => void) => () => {
      onClose()
      fn()
    }
    const commands: Result[] = [
      { id: 'c-task', group: 'คำสั่ง', title: 'เพิ่มงานใหม่', icon: <Plus className="h-4 w-4" />, run: act(() => dialogs.openTask()) },
      { id: 'c-expense', group: 'คำสั่ง', title: 'บันทึกรายจ่าย', icon: <Plus className="h-4 w-4" />, run: act(() => dialogs.openExpense()) },
      { id: 'c-note', group: 'คำสั่ง', title: 'จดโน้ต / ไอเดีย', icon: <Plus className="h-4 w-4" />, run: act(() => dialogs.openNote()) },
      { id: 'c-health', group: 'คำสั่ง', title: 'เช็กอินสุขภาพวันนี้', icon: <Plus className="h-4 w-4" />, run: act(() => dialogs.openHealth()) },
      { id: 'c-goal', group: 'คำสั่ง', title: 'ตั้งเป้าหมายใหม่', icon: <Plus className="h-4 w-4" />, run: act(() => dialogs.openGoal()) },
      { id: 'c-habit', group: 'คำสั่ง', title: 'สร้างนิสัยใหม่', icon: <Plus className="h-4 w-4" />, run: act(() => dialogs.openHabit()) },
    ]
    const pages: Result[] = NAV.map((n) => ({
      id: `p-${n.to}`,
      group: 'ไปที่หน้า',
      title: n.label,
      subtitle: n.short,
      icon: <n.icon className="h-4 w-4" />,
      run: go(n.to),
    }))
    const match = (...fields: (string | undefined)[]) => fields.some((f) => f && norm(f).includes(term))
    if (!term) return [...commands, ...pages]
    // pages match on the start of a word only (avoids "po" ⇒ "import")
    const wordStart = (...fields: string[]) => fields.some((f) => norm(f).split(/\s+/).some((w) => w.startsWith(term)))
    const out: Result[] = []
    out.push(...commands.filter((c) => match(c.title)))
    if (data) {
      out.push(
        ...data.tasks
          .filter((t) => match(t.title, t.notes, t.category))
          .slice(0, 8)
          .map((t) => ({
            id: `t-${t.id}`,
            group: 'งาน',
            title: t.title,
            subtitle: [STATUS_LABEL[t.status], t.date && relativeDay(t.date)].filter(Boolean).join(' · '),
            icon: <ListTodo className="h-4 w-4" />,
            run: act(() => dialogs.openTask(t)),
          })),
        ...data.goals
          .filter((g) => match(g.title, g.description, g.category))
          .slice(0, 5)
          .map((g) => ({ id: `g-${g.id}`, group: 'เป้าหมาย', title: g.title, icon: <Target className="h-4 w-4" />, run: go(`/goals?id=${g.id}`) })),
        ...data.habits
          .filter((h) => match(h.name, h.description))
          .slice(0, 5)
          .map((h) => ({ id: `h-${h.id}`, group: 'นิสัย', title: `${h.icon} ${h.name}`, icon: <Repeat className="h-4 w-4" />, run: go(`/habits?id=${h.id}`) })),
        ...data.notes
          .filter((n) => match(n.title, n.content, n.category, ...n.tags))
          .slice(0, 8)
          .map((n) => ({
            id: `n-${n.id}`,
            group: 'Second Brain',
            title: n.title || n.content.slice(0, 60),
            subtitle: NOTE_TYPE_LABEL[n.type] + (n.tags.length ? ' · #' + n.tags.join(' #') : ''),
            icon: <Brain className="h-4 w-4" />,
            run: act(() => dialogs.openNote(n)),
          })),
      )
    }
    if (data) {
      out.push(
        ...data.expenses
          .filter((e) => match(e.merchant, e.note))
          .slice(0, 6)
          .map((e) => ({
            id: `e-${e.id}`,
            group: 'รายจ่าย',
            title: `${e.merchant || 'รายจ่าย'} · ${e.amount.toLocaleString()} บาท`,
            subtitle: e.paidAt.replace('T', ' '),
            icon: <Wallet className="h-4 w-4" />,
            run: act(() => dialogs.openExpense(e)),
          })),
      )
    }
    out.push(...pages.filter((_, i) => wordStart(NAV[i].label, NAV[i].keywords)))
    return out
  }, [q, data, navigate, onClose, dialogs])

  useEffect(() => setActive(0), [q])
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(results.length - 1, a + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      results[active]?.run()
    } else if (e.key === 'Escape') {
      onClose()
    }
  }

  let lastGroup = ''
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[10vh]">
      <div className="animate-fade-in absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-label="ค้นหา" className="animate-pop-in relative w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-surface shadow-pop">
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search className="h-4 w-4 text-muted" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="ค้นหางาน เป้าหมาย นิสัย โน้ต หรือพิมพ์คำสั่ง…"
            aria-label="ค้นหา"
            role="combobox"
            aria-expanded
            aria-controls="search-results"
            aria-activedescendant={results[active] ? `sr-${results[active].id}` : undefined}
            className="h-12 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-muted"
          />
          <kbd className="rounded border border-border px-1.5 text-[10px] text-muted">ESC</kbd>
        </div>
        <div ref={listRef} id="search-results" role="listbox" className="max-h-[60vh] overflow-y-auto p-2">
          {data === undefined && q ? (
            <p className="p-6 text-center text-sm text-muted">กำลังค้นหา…</p>
          ) : results.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted">ไม่พบผลลัพธ์สำหรับ “{q}”</p>
          ) : (
            results.map((r, i) => {
              const header = r.group !== lastGroup
              lastGroup = r.group
              return (
                <div key={r.id}>
                  {header && <div className="px-2 pt-2 pb-1 text-[11px] font-medium text-muted">{r.group}</div>}
                  <button
                    id={`sr-${r.id}`}
                    data-idx={i}
                    role="option"
                    aria-selected={i === active}
                    onMouseMove={() => setActive(i)}
                    onClick={r.run}
                    className={cn('flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm', i === active ? 'bg-surface-2 text-fg' : 'text-fg-2')}
                  >
                    <span className="text-muted">{r.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{r.title}</span>
                      {r.subtitle && <span className="block truncate text-xs text-muted">{r.subtitle}</span>}
                    </span>
                    {i === active ? <CornerDownLeft className="h-3.5 w-3.5 text-muted" /> : <ArrowRight className="h-3.5 w-3.5 opacity-0" />}
                  </button>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
