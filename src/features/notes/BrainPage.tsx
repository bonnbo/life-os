import { useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen, Brain, Lightbulb, Pin, Search, Star, StickyNote, Tag, Trash2 } from 'lucide-react'
import { db } from '@/db/db'
import { NOTE_TYPES, type Note, type NoteType } from '@/domain/schemas'
import { NOTE_TYPE_LABEL } from '@/domain/labels'
import { useApp } from '@/app/AppProvider'
import { useDialogs } from '@/app/DialogProvider'
import { Badge, Button, Card, CardSkeleton, EmptyState, PageHeader } from '@/components/ui/primitives'
import { Input, Textarea } from '@/components/ui/form'
import { useConfirm, useToast } from '@/components/feedback'
import { createNote, deleteNote, toggleFavorite } from '@/services/notes'
import { relativeDay } from '@/lib/date'
import { cn, norm } from '@/lib/utils'
import { ValidationError } from '@/services/core'

export const NOTE_ICON: Record<NoteType, typeof StickyNote> = { note: StickyNote, idea: Lightbulb, learning: BookOpen, knowledge: Brain }

export function BrainPage() {
  const dialogs = useDialogs()
  const notes = useLiveQuery(() => db.notes.orderBy('updatedAt').reverse().toArray(), [])
  const [type, setType] = useState<NoteType | 'all'>('all')
  const [favOnly, setFavOnly] = useState(false)
  const [category, setCategory] = useState('')
  const [tag, setTag] = useState('')
  const [q, setQ] = useState('')

  const facets = useMemo(() => {
    const cats = new Map<string, number>()
    const tags = new Map<string, number>()
    for (const n of notes ?? []) {
      if (n.category) cats.set(n.category, (cats.get(n.category) ?? 0) + 1)
      for (const t of n.tags) tags.set(t, (tags.get(t) ?? 0) + 1)
    }
    return { cats: [...cats].sort((a, b) => b[1] - a[1]), tags: [...tags].sort((a, b) => b[1] - a[1]) }
  }, [notes])

  const filtered = useMemo(() => {
    const term = norm(q)
    return (notes ?? [])
      .filter((n) => {
        if (type !== 'all' && n.type !== type) return false
        if (favOnly && !n.favorite) return false
        if (category && n.category !== category) return false
        if (tag && !n.tags.includes(tag)) return false
        if (term && !norm(`${n.title} ${n.content} ${n.category} ${n.tags.join(' ')}`).includes(term)) return false
        return true
      })
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt.localeCompare(a.updatedAt))
  }, [notes, type, favOnly, category, tag, q])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: notes?.length ?? 0 }
    for (const t of NOTE_TYPES) c[t] = notes?.filter((n) => n.type === t).length ?? 0
    return c
  }, [notes])

  const filtersActive = type !== 'all' || favOnly || category || tag || q

  return (
    <div>
      <PageHeader title="Second Brain" description="เก็บโน้ต ไอเดีย และสิ่งที่เรียนรู้ ค้นหาเจอได้ทันที" actions={<Button variant="primary" onClick={() => dialogs.openNote({ type: type === 'all' ? 'note' : type })}>+ บันทึกใหม่</Button>} />
      <QuickCapture />

      <div className="mt-6 grid gap-6 lg:grid-cols-[220px_1fr]">
        <aside className="grid content-start gap-5">
          <nav className="grid gap-0.5" aria-label="ประเภทโน้ต">
            {(['all', ...NOTE_TYPES] as const).map((t) => {
              const Icon = t === 'all' ? Brain : NOTE_ICON[t]
              return (
                <button
                  key={t}
                  onClick={() => setType(t)}
                  aria-pressed={type === t}
                  className={cn('flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm', type === t ? 'bg-surface-2 font-medium text-fg' : 'text-muted hover:text-fg')}
                >
                  <Icon className="h-4 w-4" />
                  <span className="flex-1 text-left">{t === 'all' ? 'ทั้งหมด' : NOTE_TYPE_LABEL[t]}</span>
                  <span className="text-xs tabular-nums">{counts[t]}</span>
                </button>
              )
            })}
            <button
              onClick={() => setFavOnly((f) => !f)}
              aria-pressed={favOnly}
              className={cn('flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm', favOnly ? 'bg-warning-soft font-medium text-warning' : 'text-muted hover:text-fg')}
            >
              <Star className={cn('h-4 w-4', favOnly && 'fill-current')} />
              <span className="flex-1 text-left">รายการโปรด</span>
              <span className="text-xs tabular-nums">{notes?.filter((n) => n.favorite).length ?? 0}</span>
            </button>
          </nav>
          {facets.cats.length > 0 && (
            <div>
              <h4 className="mb-1.5 px-3 text-[11px] font-semibold tracking-wide text-muted uppercase">หมวดหมู่</h4>
              <div className="grid gap-0.5">
                {facets.cats.map(([c, n]) => (
                  <button key={c} onClick={() => setCategory(category === c ? '' : c)} aria-pressed={category === c} className={cn('flex justify-between rounded-lg px-3 py-1 text-sm', category === c ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg')}>
                    <span className="truncate">{c}</span>
                    <span className="text-xs">{n}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {facets.tags.length > 0 && (
            <div>
              <h4 className="mb-1.5 px-3 text-[11px] font-semibold tracking-wide text-muted uppercase">แท็ก</h4>
              <div className="flex flex-wrap gap-1 px-2">
                {facets.tags.slice(0, 30).map(([t, n]) => (
                  <button key={t} onClick={() => setTag(tag === t ? '' : t)} aria-pressed={tag === t} className={cn('rounded-md border px-2 py-0.5 text-xs', tag === t ? 'border-accent bg-accent-soft text-accent' : 'border-border text-muted hover:text-fg')}>
                    #{t} <span className="opacity-60">{n}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        <div>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาในหัวข้อ เนื้อหา แท็ก…" className="pl-8" aria-label="ค้นหาโน้ต" />
            </div>
            {filtersActive && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setType('all')
                  setFavOnly(false)
                  setCategory('')
                  setTag('')
                  setQ('')
                }}
              >
                ล้างตัวกรอง
              </Button>
            )}
          </div>
          {!notes ? (
            <Card>
              <CardSkeleton />
            </Card>
          ) : filtered.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Brain className="h-6 w-6" />}
                title={filtersActive ? 'ไม่พบโน้ตที่ตรงกับตัวกรอง' : 'คลังความรู้ยังว่างอยู่'}
                description={filtersActive ? 'ลองเปลี่ยนคำค้นหรือล้างตัวกรอง' : 'จดไอเดียหรือสิ่งที่ได้เรียนรู้วันนี้ไว้ในช่องด้านบนได้เลย'}
              />
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {filtered.map((n) => (
                <NoteCard key={n.id} note={n} onTag={setTag} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function QuickCapture() {
  const toast = useToast()
  const [text, setText] = useState('')
  const [type, setType] = useState<NoteType>('note')
  const [saving, setSaving] = useState(false)
  async function save(e?: FormEvent) {
    e?.preventDefault()
    if (!text.trim()) return
    setSaving(true)
    try {
      const [first, ...rest] = text.trim().split('\n')
      const hasBody = rest.join('\n').trim().length > 0
      await createNote({ type, title: hasBody ? first.slice(0, 200) : '', content: hasBody ? rest.join('\n').trim() : text.trim() })
      setText('')
      toast.success(`เก็บ${NOTE_TYPE_LABEL[type]}แล้ว`)
    } catch (err) {
      toast.error(err instanceof ValidationError ? err.message : err)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Card className="p-3">
      <form onSubmit={save}>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save()
          }}
          placeholder={type === 'learning' ? 'วันนี้ได้เรียนรู้อะไร? (บรรทัดแรก = หัวข้อ)' : type === 'idea' ? 'จดไอเดียไว้ก่อนลืม…' : 'Quick note… (Ctrl+Enter เพื่อบันทึก)'}
          aria-label="Quick capture"
          rows={2}
          className="min-h-0 resize-none border-0 bg-transparent px-1 focus:ring-0"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            {NOTE_TYPES.map((t) => {
              const Icon = NOTE_ICON[t]
              return (
                <button key={t} type="button" onClick={() => setType(t)} aria-pressed={type === t} className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs', type === t ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-surface-2')}>
                  <Icon className="h-3.5 w-3.5" />
                  {NOTE_TYPE_LABEL[t]}
                </button>
              )
            })}
          </div>
          <Button type="submit" variant="primary" size="sm" loading={saving} disabled={!text.trim()}>
            บันทึก
          </Button>
        </div>
      </form>
    </Card>
  )
}

export function NoteCard({ note: n, onTag }: { note: Note; onTag?: (t: string) => void }) {
  const { today } = useApp()
  const dialogs = useDialogs()
  const toast = useToast()
  const confirm = useConfirm()
  const Icon = NOTE_ICON[n.type]
  return (
    <Card className="group flex flex-col p-4 transition-colors hover:border-border-strong">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Badge tone={n.type === 'idea' ? 'warning' : n.type === 'learning' ? 'success' : n.type === 'knowledge' ? 'info' : 'neutral'}>
          <Icon className="h-3 w-3" /> {NOTE_TYPE_LABEL[n.type]}
        </Badge>
        <div className="flex items-center gap-0.5">
          {n.pinnedToDashboard && <Pin className="h-3.5 w-3.5 text-muted" aria-label="ปักหมุดบน Dashboard" />}
          <button onClick={() => toggleFavorite(n).catch(toast.error)} aria-pressed={n.favorite} aria-label={n.favorite ? 'นำออกจากรายการโปรด' : 'เพิ่มในรายการโปรด'} className={cn('rounded p-1', n.favorite ? 'text-warning' : 'text-muted hover:text-fg')}>
            <Star className={cn('h-4 w-4', n.favorite && 'fill-current')} />
          </button>
          <button
            aria-label="ลบโน้ต"
            className="rounded p-1 text-muted opacity-100 hover:text-danger sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
            onClick={async () => {
              if (!(await confirm({ title: 'ลบโน้ตนี้?', message: n.title || n.content.slice(0, 80), confirmLabel: 'ลบ', danger: true }))) return
              await deleteNote(n.id).catch(toast.error)
              toast.success('ลบโน้ตแล้ว', { label: 'เลิกทำ', onClick: () => void db.notes.put(n) })
            }}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      <button onClick={() => dialogs.openNote(n)} className="flex-1 text-left">
        {n.title && <h3 className="mb-1 line-clamp-2 text-sm font-semibold text-fg">{n.title}</h3>}
        <p className="line-clamp-4 text-sm whitespace-pre-wrap text-fg-2">{n.content}</p>
      </button>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
        <span>{relativeDay(n.date, today)}</span>
        {n.category && <span>· {n.category}</span>}
        {n.tags.map((t) => (
          <button key={t} onClick={() => onTag?.(t)} className="inline-flex items-center gap-0.5 hover:text-accent">
            <Tag className="h-2.5 w-2.5" />
            {t}
          </button>
        ))}
      </div>
    </Card>
  )
}
