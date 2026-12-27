/**
 * "Hide amounts" privacy switch – device-local (not synced), so opening the app
 * in front of other people on one device does not affect the other.
 * Anything with the `money` class is blurred while it is on.
 */
import { useSyncExternalStore } from 'react'

const KEY = 'lifeos.hideMoney'
const listeners = new Set<() => void>()

function read() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

function apply(v: boolean) {
  document.documentElement.classList.toggle('hide-money', v)
}

let hidden = typeof window !== 'undefined' ? read() : false
if (typeof document !== 'undefined') apply(hidden)

export function setHideMoney(v: boolean) {
  hidden = v
  try {
    localStorage.setItem(KEY, v ? '1' : '0')
  } catch {
    /* private mode */
  }
  apply(v)
  listeners.forEach((l) => l())
}

export function useHideMoney(): [boolean, (v: boolean) => void] {
  const v = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => hidden,
    () => false,
  )
  return [v, setHideMoney]
}
