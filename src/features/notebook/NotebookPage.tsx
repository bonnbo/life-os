import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bold, Heading1, Heading2, Highlighter, Italic, List, ListOrdered, Minus, Pilcrow, Pin, Plus, Quote, Redo2, Strikethrough, Trash2, Underline, Undo2 } from 'lucide-react'
import { db } from '@/db/db'
import type { Page } from '@/domain/life'
import { useConfirm, useToast } from '@/components/feedback'
import { CardSkeleton } from '@/components/ui/primitives'
import { softCard } from '@/components/ui/soft'
import { formatDateTime } from '@/lib/date'
import { htmlToText, sanitizeHtml } from '@/lib/sanitize'
import { cn } from '@/lib/utils'
import { createPage, deletePage, updatePage } from '@/services/life'

export function NotebookPage() {
  const pages = useLiveQuery(() => db.pages.orderBy('updatedAt').reverse().toArray(), [])
  const [activeId, setActiveId] = useState<string | null>(null)
  const toast = useToast()

  if (!pages) return <CardSkeleton rows={6} />
  const sorted = [...pages].sort((a, b) => Number(b.pinned) - Number(a.pinned))
  const active = sorted.find((p) => p.id === activeId) ?? sorted[0]

  const add = () =>
    createPage()
      .then((p) => setActiveId(p.id))
      .catch(toast.error)

  return (
    <div className="mx-auto grid max-w-6xl gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
      <aside className={cn(softCard, 'h-fit p-4 md:sticky md:top-20')}>
        <div className="mb-3 flex items-center justify-between">
          <h1 className="text-lg font-semibold">Pages</h1>
          <button onClick={add} className="grid h-7 w-7 place-items-center rounded-full bg-fg text-bg" aria-label="สร้างหน้าใหม่">
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {sorted.length === 0 && <p className="text-sm text-muted">ยังไม่มีหน้า กด + เพื่อเริ่มเขียน</p>}
        <ul className="flex gap-2 overflow-x-auto md:block md:space-y-1.5">
          {sorted.map((p) => (
            <li key={p.id} className="w-48 shrink-0 md:w-auto">
              <button
                onClick={() => setActiveId(p.id)}
                className={cn('w-full rounded-2xl px-3 py-2.5 text-left transition-colors', p.id === active?.id ? 'bg-fg text-bg' : 'bg-surface-2 hover:bg-surface-3')}
              >
                <span className="flex items-start gap-1">
                  <span className="line-clamp-2 flex-1 text-sm font-medium">{p.title || 'ไม่มีชื่อ'}</span>
                  {p.pinned && <Pin className="mt-0.5 h-3 w-3 shrink-0" />}
                </span>
                <span className={cn('mt-0.5 block truncate text-xs', p.id === active?.id ? 'opacity-70' : 'text-muted')}>{htmlToText(p.html) || 'ยังไม่มีเนื้อหา'}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {active ? (
        <Editor key={active.id} page={active} onDeleted={() => setActiveId(null)} />
      ) : (
        <section className={cn(softCard, 'grid min-h-[50vh] place-items-center p-8 text-center')}>
          <div>
            <p className="font-medium">สมุดโน้ตว่างอยู่</p>
            <p className="mt-1 text-sm text-muted">จดไอเดีย บันทึกประชุม หรือร่างแผนงานได้ที่นี่</p>
            <button onClick={add} className="mt-4 rounded-full bg-fg px-5 py-2 text-sm font-medium text-bg">
              + หน้าใหม่
            </button>
          </div>
        </section>
      )}
    </div>
  )
}

function Editor({ page, onDeleted }: { page: Page; onDeleted: () => void }) {
  const toast = useToast()
  const confirm = useConfirm()
  const body = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const [title, setTitle] = useState(page.title)
  const [saved, setSaved] = useState(true)
  const dirty = useRef(false)

  // load the page HTML once per page (key = page.id remounts the editor)
  useEffect(() => {
    if (body.current) body.current.innerHTML = sanitizeHtml(page.html)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const flush = () => {
    window.clearTimeout(timer.current)
    if (!body.current || !dirty.current) return
    dirty.current = false
    updatePage(page.id, { html: body.current.innerHTML })
      .then(() => setSaved(true))
      .catch(toast.error)
  }
  const scheduleSave = () => {
    dirty.current = true
    setSaved(false)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 600)
  }
  // save pending edits when leaving the page
  useEffect(() => () => flush(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const exec = (cmd: string, value?: string) => {
    body.current?.focus()
    document.execCommand(cmd, false, value)
    scheduleSave()
  }
  const highlight = () => {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !body.current?.contains(sel.anchorNode)) return
    const range = sel.getRangeAt(0)
    const mark = document.createElement('mark')
    try {
      mark.appendChild(range.extractContents())
      range.insertNode(mark)
      scheduleSave()
    } catch {
      /* selection spans incompatible nodes – ignore */
    }
  }

  async function remove() {
    if (!(await confirm({ title: 'ลบหน้านี้?', message: `“${page.title || 'ไม่มีชื่อ'}” จะถูกลบ`, confirmLabel: 'ลบ', danger: true }))) return
    window.clearTimeout(timer.current)
    dirty.current = false
    await deletePage(page.id).catch(toast.error)
    onDeleted()
    toast.success('ลบหน้าแล้ว', { label: 'เลิกทำ', onClick: () => void db.pages.put(page) })
  }

  return (
    <section className="min-w-0 space-y-3">
      <div className={cn(softCard, 'flex flex-wrap items-center gap-0.5 p-2')} role="toolbar" aria-label="จัดรูปแบบ">
        <Tool label="หัวข้อใหญ่" onClick={() => exec('formatBlock', '<h1>')}><Heading1 /></Tool>
        <Tool label="หัวข้อรอง" onClick={() => exec('formatBlock', '<h2>')}><Heading2 /></Tool>
        <Tool label="ข้อความปกติ" onClick={() => exec('formatBlock', '<p>')}><Pilcrow /></Tool>
        <Sep />
        <Tool label="ตัวหนา (Ctrl+B)" onClick={() => exec('bold')}><Bold /></Tool>
        <Tool label="ตัวเอียง (Ctrl+I)" onClick={() => exec('italic')}><Italic /></Tool>
        <Tool label="ขีดเส้นใต้ (Ctrl+U)" onClick={() => exec('underline')}><Underline /></Tool>
        <Tool label="ขีดฆ่า" onClick={() => exec('strikeThrough')}><Strikethrough /></Tool>
        <Tool label="ไฮไลต์" onClick={highlight}><Highlighter /></Tool>
        <Sep />
        <Tool label="รายการจุด" onClick={() => exec('insertUnorderedList')}><List /></Tool>
        <Tool label="รายการตัวเลข" onClick={() => exec('insertOrderedList')}><ListOrdered /></Tool>
        <Tool label="คำพูด" onClick={() => exec('formatBlock', '<blockquote>')}><Quote /></Tool>
        <Tool label="เส้นคั่น" onClick={() => exec('insertHorizontalRule')}><Minus /></Tool>
        <Sep />
        <Tool label="เลิกทำ" onClick={() => exec('undo')}><Undo2 /></Tool>
        <Tool label="ทำซ้ำ" onClick={() => exec('redo')}><Redo2 /></Tool>
        <span className="ml-auto flex items-center gap-1">
          <span className="px-2 text-[11px] text-muted">{saved ? `บันทึกแล้ว · ${formatDateTime(page.updatedAt)}` : 'กำลังบันทึก…'}</span>
          <Tool label={page.pinned ? 'เลิกปักหมุด' : 'ปักหมุด'} active={page.pinned} onClick={() => updatePage(page.id, { pinned: !page.pinned }).catch(toast.error)}><Pin /></Tool>
          <Tool label="ลบหน้า" onClick={remove}><Trash2 /></Tool>
        </span>
      </div>

      <article className={cn(softCard, 'min-h-[65vh] px-6 py-8 sm:px-12 sm:py-10')}>
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            setSaved(false)
          }}
          onBlur={() => title !== page.title && updatePage(page.id, { title }).then(() => setSaved(true), toast.error)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), body.current?.focus())}
          placeholder="ไม่มีชื่อ"
          aria-label="ชื่อหน้า"
          className="w-full bg-transparent text-2xl sm:text-3xl font-semibold tracking-tight placeholder:text-muted/50 focus:outline-none"
        />
        <div
          ref={body}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline
          aria-label="เนื้อหา"
          data-placeholder="เริ่มเขียน…"
          onInput={scheduleSave}
          onBlur={flush}
          className="notebook-body mt-4 min-h-[50vh] focus:outline-none"
        />
      </article>
    </section>
  )
}

function Tool({ label, onClick, children, active }: { label: string; onClick: () => void; children: ReactNode; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault() /* keep the text selection */}
      onClick={onClick}
      className={cn('grid h-8 w-8 place-items-center rounded-lg text-fg-2 hover:bg-surface-2 [&>svg]:h-4 [&>svg]:w-4', active && 'bg-fg text-bg hover:bg-fg')}
    >
      {children}
    </button>
  )
}

const Sep = () => <span className="mx-1 h-5 w-px bg-border" aria-hidden />
