import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import type { Settings } from '@/domain/schemas'
import { SettingsSchema } from '@/domain/schemas'
import { autoSnapshotIfDue } from '@/services/backup'
import { materializeAll } from '@/services/recurrences'
import { ensureMoneySeed, generateRecurringExpenses } from '@/services/money'
import { defaultSettings, loadSettings, normalizeSettings } from '@/services/settings'
import { setTimeZone, today } from '@/lib/date'
import { errorMessage } from '@/lib/utils'
import { startSync } from '@/sync/sync'

interface AppState {
  settings: Settings
  /** Current local day – updates when the day rolls over. */
  today: string
  /** Bumps every minute so time-based UI refreshes. */
  minute: number
}

const Ctx = createContext<AppState | null>(null)

function applyTheme(theme: Settings['theme']) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#12110f' : '#efebe5')
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [fatal, setFatal] = useState<string | null>(null)
  const [minute, setMinute] = useState(0)
  const [day, setDay] = useState(today())

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        if (navigator.storage?.persist) await navigator.storage.persist().catch(() => false)
        await loadSettings()
        await materializeAll().catch((e) => console.warn('recurrence generation failed', e))
        await ensureMoneySeed().catch((e) => console.warn('money seed failed', e))
        await generateRecurringExpenses().catch((e) => console.warn('fixed expense generation failed', e))
        if (!cancelled) setReady(true)
        startSync()
        autoSnapshotIfDue().catch((e) => console.warn('auto snapshot failed', e))
      } catch (e) {
        if (!cancelled) setFatal(errorMessage(e))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const raw = useLiveQuery(() => db.settings.get('app'), [])
  const parsed = raw ? SettingsSchema.safeParse(raw) : null
  const settings = useMemo(() => normalizeSettings(parsed?.success ? parsed.data : defaultSettings()), [raw]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setTimeZone(settings.timeZone)
    setDay(today())
  }, [settings.timeZone])

  useEffect(() => {
    applyTheme(settings.theme)
    if (settings.theme !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const fn = () => applyTheme('system')
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [settings.theme])

  // day rollover → extend recurring tasks
  const firstDay = useRef(day)
  useEffect(() => {
    if (day === firstDay.current) return
    materializeAll(day).catch((e) => console.warn('recurrence generation failed', e))
    generateRecurringExpenses(day).catch((e) => console.warn('fixed expense generation failed', e))
  }, [day])

  useEffect(() => {
    const t = setInterval(() => {
      setMinute((m) => m + 1)
      setDay(today())
    }, 60_000)
    return () => clearInterval(t)
  }, [])

  if (fatal) {
    return (
      <div className="grid min-h-full place-items-center p-6 text-center">
        <div className="max-w-md">
          <h1 className="text-lg font-semibold">ไม่สามารถเปิดฐานข้อมูลได้</h1>
          <p className="mt-2 text-sm text-muted">
            เบราว์เซอร์อาจปิดการใช้งาน IndexedDB (เช่น โหมดไม่ระบุตัวตนบางแบบ) — {fatal}
          </p>
        </div>
      </div>
    )
  }
  if (!ready || raw === undefined) {
    return (
      <div className="grid min-h-full place-items-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" aria-label="กำลังโหลด" />
      </div>
    )
  }

  return <Ctx.Provider value={{ settings, today: day, minute }}>{children}</Ctx.Provider>
}

export function useApp() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useApp outside AppProvider')
  return c
}
