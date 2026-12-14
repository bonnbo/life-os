/**
 * Google sign-in (Google Identity Services token flow) + Drive appDataFolder I/O.
 *
 * Browser-only: no backend, no refresh token. An access token lasts ~1 hour;
 * after that the user taps "sync" once (a user gesture is needed for the
 * Google popup) and, having consented before, the popup closes by itself.
 * Scope `drive.appdata` = a hidden per-app folder in the user's own Drive –
 * the app cannot see any other file.
 */

const SCOPE_APPDATA = 'https://www.googleapis.com/auth/drive.appdata'
/** files this app created (the Inbox sheet) – nothing else in Drive */
export const SCOPE_FILE = 'https://www.googleapis.com/auth/drive.file'
const SCOPE = `${SCOPE_APPDATA} ${SCOPE_FILE}`
const GIS_SRC = 'https://accounts.google.com/gsi/client'
const FILE_NAME = 'lifeos-sync.json'
const LS_TOKEN = 'lifeos.sync.token'
const LS_CLIENT = 'lifeos.sync.clientId'

/** Public OAuth client id baked in at build time (not a secret). */
const BUILT_IN_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || '676951522854-v5l0ef5j7ecnbu41ofde7b5v413eq248.apps.googleusercontent.com'

interface TokenResponse {
  access_token?: string
  expires_in?: number
  scope?: string
  error?: string
  error_description?: string
}
interface TokenClient {
  requestAccessToken(o?: { prompt?: string }): void
}
interface GoogleOAuth2 {
  initTokenClient(c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type?: string; message?: string }) => void }): TokenClient
  revoke(token: string, done?: () => void): void
}
declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 } }
  }
}

export function getClientId(): string {
  try {
    return localStorage.getItem(LS_CLIENT)?.trim() || BUILT_IN_CLIENT_ID
  } catch {
    return BUILT_IN_CLIENT_ID
  }
}

export function setClientId(id: string) {
  try {
    if (id.trim()) localStorage.setItem(LS_CLIENT, id.trim())
    else localStorage.removeItem(LS_CLIENT)
  } catch {
    /* ignore */
  }
}

export const hasBuiltInClientId = () => !!BUILT_IN_CLIENT_ID

/* ---------------- token ---------------- */

interface StoredToken {
  token: string
  exp: number
  scope?: string
}

export function storedToken(): string | null {
  try {
    const raw = localStorage.getItem(LS_TOKEN)
    if (!raw) return null
    const t = JSON.parse(raw) as StoredToken
    return t.exp - Date.now() > 60_000 ? t.token : null
  } catch {
    return null
  }
}

function saveToken(token: string, expiresIn: number, scope: string) {
  localStorage.setItem(LS_TOKEN, JSON.stringify({ token, exp: Date.now() + expiresIn * 1000, scope } satisfies StoredToken))
}

/** Whether the stored (valid) token carries `scope`. Old tokens without scope info count as appdata-only. */
export function tokenHasScope(scope: string): boolean {
  try {
    const raw = localStorage.getItem(LS_TOKEN)
    if (!raw) return false
    const t = JSON.parse(raw) as StoredToken
    return (t.scope ?? '').split(' ').includes(scope)
  } catch {
    return false
  }
}

export function forgetToken() {
  localStorage.removeItem(LS_TOKEN)
}

let gisPromise: Promise<GoogleOAuth2> | null = null
function loadGis(): Promise<GoogleOAuth2> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2)
  gisPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = GIS_SRC
    s.async = true
    s.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google.accounts.oauth2) : reject(new Error('โหลด Google Sign-In ไม่สำเร็จ')))
    s.onerror = () => {
      gisPromise = null
      reject(new Error('โหลด Google Sign-In ไม่ได้ (ออฟไลน์อยู่หรือเปล่า?)'))
    }
    document.head.appendChild(s)
  })
  return gisPromise
}

/** Warm the script up so the popup can open synchronously inside a tap. */
export function preloadGoogle() {
  if (getClientId()) loadGis().catch(() => {})
}

/**
 * Ask Google for an access token. Must be called from a click/tap.
 * `consent` forces the account chooser + consent screen (first connect).
 */
export async function signIn(consent: boolean): Promise<string> {
  const clientId = getClientId()
  if (!clientId) throw new Error('ยังไม่ได้ตั้งค่า Google Client ID')
  const oauth2 = await loadGis()
  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error_description || r.error || 'ไม่ได้รับสิทธิ์จาก Google'))
        saveToken(r.access_token, r.expires_in ?? 3600, r.scope ?? SCOPE)
        resolve(r.access_token)
      },
      error_callback: (e) =>
        reject(new Error(e.type === 'popup_closed' ? 'ปิดหน้าต่าง Google ก่อนเสร็จ' : e.type === 'popup_failed_to_open' ? 'เบราว์เซอร์บล็อกป๊อปอัป ลองกดอีกครั้ง' : e.message || 'ล็อกอิน Google ไม่สำเร็จ')),
    })
    client.requestAccessToken({ prompt: consent ? 'consent' : '' })
  })
}

export async function signOut() {
  const t = storedToken()
  forgetToken()
  if (t && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(t)
}

/* ---------------- Drive ---------------- */

export class AuthExpiredError extends Error {
  constructor() {
    super('สิทธิ์ Google หมดอายุ แตะซิงค์อีกครั้ง')
  }
}

async function drive(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } })
  if (res.status === 401) {
    forgetToken()
    throw new AuthExpiredError()
  }
  if (!res.ok) {
    let msg = `Google Drive error ${res.status}`
    try {
      const j = (await res.json()) as { error?: { message?: string } }
      if (j.error?.message) msg += `: ${j.error.message}`
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  return res
}

export interface RemoteFile {
  id: string
  modifiedTime: string
}

export async function findSyncFile(token: string): Promise<RemoteFile | null> {
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`)
  const res = await drive(token, `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&pageSize=10`)
  const j = (await res.json()) as { files?: RemoteFile[] }
  return j.files?.[0] ?? null
}

export async function downloadFile(token: string, id: string): Promise<string> {
  const res = await drive(token, `https://www.googleapis.com/drive/v3/files/${id}?alt=media`)
  return res.text()
}

export async function uploadFile(token: string, body: string, existingId: string | null): Promise<RemoteFile> {
  if (existingId) {
    const res = await drive(token, `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media&fields=id,modifiedTime`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    })
    return (await res.json()) as RemoteFile
  }
  const boundary = 'lifeos' + Math.random().toString(36).slice(2)
  const meta = JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' })
  const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`
  const res = await drive(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart,
  })
  return (await res.json()) as RemoteFile
}
