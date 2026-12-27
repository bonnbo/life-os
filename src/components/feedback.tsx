/**
 * App-wide feedback: toasts + confirmation dialogs.
 *   const toast = useToast();   toast.success('บันทึกแล้ว')
 *   const confirm = useConfirm(); if (await confirm({...})) …
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CircleCheck, Info, X, XCircle } from 'lucide-react'
import { cn, errorMessage } from '@/lib/utils'
import { Modal } from './ui/Modal'
import { Button } from './ui/primitives'

type ToastKind = 'success' | 'error' | 'info'
interface ToastItem {
  id: number
  kind: ToastKind
  message: string
  action?: { label: string; onClick: () => void }
}

interface ToastApi {
  success: (m: string, action?: ToastItem['action']) => void
  error: (m: string | unknown) => void
  info: (m: string, action?: ToastItem['action']) => void
}

interface ConfirmOptions {
  title: string
  message?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

const ToastCtx = createContext<ToastApi | null>(null)
const ConfirmCtx = createContext<((o: ConfirmOptions) => Promise<boolean>) | null>(null)

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const seq = useRef(0)
  const [confirmState, setConfirmState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null)

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const push = useCallback(
    (kind: ToastKind, message: string, action?: ToastItem['action']) => {
      const id = ++seq.current
      setToasts((t) => [...t.slice(-3), { id, kind, message, action }])
      setTimeout(() => dismiss(id), kind === 'error' ? 6000 : action ? 5000 : 3000)
    },
    [dismiss],
  )
  const api = useMemo<ToastApi>(
    () => ({
      success: (m, a) => push('success', m, a),
      info: (m, a) => push('info', m, a),
      error: (m) => {
        if (typeof m !== 'string') console.error(m)
        push('error', typeof m === 'string' ? m : errorMessage(m))
      },
    }),
    [push],
  )

  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setConfirmState({ ...o, resolve })), [])
  const close = (v: boolean) => {
    confirmState?.resolve(v)
    setConfirmState(null)
  }

  const icons = {
    success: <CircleCheck className="h-4 w-4 text-success" />,
    error: <XCircle className="h-4 w-4 text-danger" />,
    info: <Info className="h-4 w-4 text-info" />,
  }

  return (
    <ToastCtx.Provider value={api}>
      <ConfirmCtx.Provider value={confirm}>
        {children}
        <div
          className="pointer-events-none fixed inset-x-0 top-[4.5rem] z-[60] flex flex-col items-center gap-2 px-4 lg:top-auto lg:right-6 lg:bottom-24 lg:left-auto lg:items-end"
          aria-live="polite"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role={t.kind === 'error' ? 'alert' : 'status'}
              className="animate-pop-in pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-fg shadow-pop"
            >
              {icons[t.kind]}
              <span className="flex-1">{t.message}</span>
              {t.action && (
                <button
                  className="text-xs font-semibold text-accent hover:underline"
                  onClick={() => {
                    t.action!.onClick()
                    dismiss(t.id)
                  }}
                >
                  {t.action.label}
                </button>
              )}
              <button onClick={() => dismiss(t.id)} className="text-muted hover:text-fg" aria-label="ปิดการแจ้งเตือน">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        <Modal
          open={!!confirmState}
          onClose={() => close(false)}
          title={confirmState?.title ?? ''}
          size="sm"
          initialFocus
          footer={
            <>
              <Button variant="ghost" onClick={() => close(false)}>
                {confirmState?.cancelLabel ?? 'ยกเลิก'}
              </Button>
              <Button variant={confirmState?.danger ? 'danger' : 'primary'} onClick={() => close(true)} data-autofocus>
                {confirmState?.confirmLabel ?? 'ยืนยัน'}
              </Button>
            </>
          }
        >
          <div className="flex gap-3">
            {confirmState?.danger && (
              <div className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full bg-danger-soft text-danger')}>
                <AlertTriangle className="h-4 w-4" />
              </div>
            )}
            <div className="text-sm text-fg-2">{confirmState?.message}</div>
          </div>
        </Modal>
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  )
}

export function useToast() {
  const c = useContext(ToastCtx)
  if (!c) throw new Error('useToast outside FeedbackProvider')
  return c
}

export function useConfirm() {
  const c = useContext(ConfirmCtx)
  if (!c) throw new Error('useConfirm outside FeedbackProvider')
  return c
}
