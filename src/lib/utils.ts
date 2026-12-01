import { clsx, type ClassValue } from 'clsx'

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs)
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

export function pct(n: number, digits = 0) {
  if (!Number.isFinite(n)) return '–'
  return `${(n * 100).toFixed(digits)}%`
}

export function round(n: number, digits = 1) {
  const f = 10 ** digits
  return Math.round(n * f) / f
}

export function avg(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x))
  if (!v.length) return null
  return v.reduce((a, b) => a + b, 0) / v.length
}

export function groupBy<T, K extends string | number>(xs: T[], key: (x: T) => K): Record<K, T[]> {
  const out = {} as Record<K, T[]>
  for (const x of xs) {
    const k = key(x)
    ;(out[k] ??= []).push(x)
  }
  return out
}

export function downloadFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message
  return String(e)
}

/** Normalise text for search (case + Thai-safe). */
export function norm(s: string) {
  return s.toLocaleLowerCase('th').normalize('NFC').trim()
}
