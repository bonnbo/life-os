/**
 * PWA runtime state: service-worker updates + install prompt.
 * Tiny external store consumed with useSyncExternalStore.
 */
import { useSyncExternalStore } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface PwaState {
  needRefresh: boolean
  offlineReady: boolean
  canInstall: boolean
  installed: boolean
  swSupported: boolean
}

let state: PwaState = {
  needRefresh: false,
  offlineReady: false,
  canInstall: false,
  installed: typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches,
  swSupported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
}
const listeners = new Set<() => void>()
const set = (p: Partial<PwaState>) => {
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}

let updateSW: ((reload?: boolean) => Promise<void>) | null = null
let deferredPrompt: BeforeInstallPromptEvent | null = null

export async function initPwa() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = e as BeforeInstallPromptEvent
    set({ canInstall: true })
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    set({ canInstall: false, installed: true })
  })
  // Notification clicks may ask an open window to navigate (fallback path).
  navigator.serviceWorker?.addEventListener('message', (e) => {
    if (e.data?.type === 'NAVIGATE' && typeof e.data.url === 'string') window.location.href = e.data.url
  })
  // a controlling service worker means the app shell is cached → works offline
  if (navigator.serviceWorker?.controller) set({ offlineReady: true })
  if (!import.meta.env.PROD || !state.swSupported) return
  const { registerSW } = await import('virtual:pwa-register')
  updateSW = registerSW({
    onNeedRefresh: () => set({ needRefresh: true }),
    onOfflineReady: () => set({ offlineReady: true }),
    onRegisterError: (e) => console.warn('SW registration failed', e),
  })
}

export function applyUpdate() {
  set({ needRefresh: false })
  return updateSW?.(true)
}

export function dismissUpdate() {
  set({ needRefresh: false })
}

export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) return false
  await deferredPrompt.prompt()
  const { outcome } = await deferredPrompt.userChoice
  deferredPrompt = null
  set({ canInstall: false, installed: outcome === 'accepted' || state.installed })
  return outcome === 'accepted'
}

export function usePwa() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}
