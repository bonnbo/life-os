import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/** Catches render errors so one broken widget never blanks the whole app. */
export class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI error', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="rounded-2xl border border-danger/40 bg-danger-soft p-6 text-sm">
        <p className="font-semibold text-danger">เกิดข้อผิดพลาดในการแสดงผล{this.props.label ? ` (${this.props.label})` : ''}</p>
        <p className="mt-1 text-fg-2">ข้อมูลของคุณยังปลอดภัยอยู่ในเครื่อง ลองโหลดหน้านี้ใหม่อีกครั้ง</p>
        <pre className="mt-3 overflow-x-auto text-xs text-muted">{this.state.error.message}</pre>
        <button className="mt-3 rounded-lg bg-surface px-3 py-1.5 text-xs font-medium" onClick={() => this.setState({ error: null })}>
          ลองอีกครั้ง
        </button>
      </div>
    )
  }
}
