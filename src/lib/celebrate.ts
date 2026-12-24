/**
 * Little moments of delight: confetti bursts + a short vibration on phones.
 * Loaded lazily, and skipped entirely when the user prefers reduced motion.
 */
const COLORS = ['#7fae86', '#e89aa0', '#ef8a3c', '#d8cbb8', '#f6c35b']

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

type Confetti = typeof import('canvas-confetti')
let lib: Promise<Confetti> | null = null
const load = () => (lib ??= import('canvas-confetti').then((m) => (m.default ?? m) as unknown as Confetti))

export function haptic(ms = 12) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* unsupported */
  }
}

/** Small burst from an element (e.g. the checkbox that was just ticked). */
export function burstFrom(el: Element | null | undefined) {
  haptic()
  if (reduced() || !el) return
  const r = el.getBoundingClientRect()
  const origin = { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight }
  void load().then((confetti) =>
    confetti({ particleCount: 26, spread: 62, startVelocity: 22, gravity: 0.9, ticks: 90, scalar: 0.7, origin, colors: COLORS, disableForReducedMotion: true }),
  )
}

/** Big two-sided celebration (100 % of the day done, streak milestones …). */
export function celebrate() {
  haptic(30)
  if (reduced()) return
  void load().then((confetti) => {
    const base = { particleCount: 70, spread: 75, startVelocity: 45, ticks: 200, colors: COLORS, disableForReducedMotion: true }
    confetti({ ...base, angle: 60, origin: { x: 0, y: 0.75 } })
    confetti({ ...base, angle: 120, origin: { x: 1, y: 0.75 } })
    setTimeout(() => confetti({ ...base, particleCount: 50, spread: 110, origin: { x: 0.5, y: 0.35 } }), 250)
  })
}
