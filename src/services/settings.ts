import { db } from '@/db/db'
import { DASHBOARD_WIDGETS, SettingsSchema, type Settings } from '@/domain/schemas'
import { defaultTimeZone, isValidTimeZone, nowISO, setTimeZone } from '@/lib/date'
import { parseOrThrow, ValidationError } from './core'

export function defaultSettings(): Settings {
  return SettingsSchema.parse({ id: 'app', timeZone: defaultTimeZone() })
}

/** Make sure dashboard config lists every known widget (new widgets get appended). */
function normalize(s: Settings): Settings {
  const known = new Set(s.dashboard.map((w) => w.id))
  const dashboard = [...s.dashboard.filter((w) => DASHBOARD_WIDGETS.includes(w.id))]
  for (const id of DASHBOARD_WIDGETS) if (!known.has(id)) dashboard.push({ id, visible: true })
  return { ...s, dashboard, timeZone: isValidTimeZone(s.timeZone) ? s.timeZone : defaultTimeZone() }
}

export async function loadSettings(): Promise<Settings> {
  const raw = await db.settings.get('app')
  let s: Settings
  if (!raw) {
    s = defaultSettings()
    await db.settings.put(s)
  } else {
    const r = SettingsSchema.safeParse(raw)
    s = normalize(r.success ? r.data : defaultSettings())
  }
  setTimeZone(s.timeZone)
  return s
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  if (patch.timeZone !== undefined && !isValidTimeZone(patch.timeZone)) {
    throw new ValidationError({ timeZone: 'Time zone ไม่ถูกต้อง' })
  }
  const prev = (await db.settings.get('app')) ?? defaultSettings()
  const next = normalize(parseOrThrow(SettingsSchema, { ...prev, ...patch, id: 'app', updatedAt: nowISO() }))
  await db.settings.put(next)
  setTimeZone(next.timeZone)
  try {
    localStorage.setItem('lifeos.theme', next.theme)
  } catch {
    /* storage may be unavailable */
  }
  return next
}
