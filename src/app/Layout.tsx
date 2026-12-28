import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import {
  Bell,
  Brain,
  CheckCheck,
  ChevronDown,
  Cloud,
  CloudAlert,
  CloudOff,
  HeartPulse,
  Lightbulb,
  ListTodo,
  Menu,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Sun,
  Target,
  Wallet,
  X,
  Eye,
  EyeOff,
} from 'lucide-react'
import { NAV } from './nav'
import { GlobalSearch } from './GlobalSearch'
import { useDialogs } from './DialogProvider'
import { useApp } from './AppProvider'
import { Button } from '@/components/ui/primitives'
import { Popover } from '@/components/ui/Popover'
import { useToast } from '@/components/feedback'
import { dismiss, markRead, useNotifications } from '@/features/notifications/useNotifications'
import { useDeviceReminders } from '@/features/notifications/useDeviceReminders'
import { applyUpdate, dismissUpdate, usePwa } from '@/pwa/pwa'
import { updateSettings } from '@/services/settings'
import { formatDate } from '@/lib/date'
import { cn, errorMessage } from '@/lib/utils'
import { syncNow, useSync } from '@/sync/sync'
import { QuickMoneyFab } from '@/features/money/QuickMoneySheet'
import { useHideMoney } from '@/lib/privacy'
import { agoText } from '@/lib/date'

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-2">
      <div className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-accent-fg">
        <CheckCheck className="h-4 w-4" strokeWidth={2.5} />
      </div>
      <div className="leading-tight">
        <div className="text-sm font-semibold text-fg">Life OS</div>
        <div className="text-[11px] text-muted">Personal operating system</div>
      </div>
    </div>
  )
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5" aria-label="เมนูหลัก">
      {NAV.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.to === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
              isActive ? 'bg-surface-2 font-medium text-fg' : 'text-muted hover:bg-surface-2/60 hover:text-fg',
            )
          }
        >
          {({ isActive }) => (
            <>
              <n.icon className={cn('h-4 w-4', isActive && 'text-accent')} />
              {n.label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

/** Desktop: pill tab bar of primary modules + “เพิ่มเติม” menu for the rest. */
function TopNav() {
  const { pathname } = useLocation()
  const more = NAV.filter((n) => !n.primary)
  const moreActive = more.some((n) => pathname === n.to || pathname.startsWith(`${n.to}/`))
  const pillCls = (active: boolean) =>
    cn('inline-flex h-8 items-center rounded-full px-3.5 text-sm whitespace-nowrap transition-colors', active ? 'bg-fg text-bg font-medium' : 'text-fg-2 hover:bg-surface-2 hover:text-fg')
  return (
    <nav aria-label="เมนูหลัก" className="hidden items-center gap-0.5 rounded-full bg-surface p-1 shadow-card ring-1 ring-border/60 xl:flex">
      {NAV.filter((n) => n.primary).map((n) => (
        <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => pillCls(isActive)}>
          {n.label}
        </NavLink>
      ))}
      <Popover
        trigger={({ toggle, open }) => (
          <button onClick={toggle} aria-expanded={open} aria-haspopup="menu" className={cn(pillCls(moreActive), 'gap-1')}>
            เพิ่มเติม <ChevronDown className="h-3.5 w-3.5" />
          </button>
        )}
        className="w-56 p-1.5"
      >
        {(close) => (
          <div role="menu">
            {more.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                role="menuitem"
                onClick={close}
                className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm', isActive ? 'bg-surface-2 font-medium text-fg' : 'text-fg-2 hover:bg-surface-2 hover:text-fg')}
              >
                <n.icon className="h-4 w-4 text-muted" />
                {n.label}
              </NavLink>
            ))}
          </div>
        )}
      </Popover>
    </nav>
  )
}

function SyncButton() {
  const sync = useSync()
  const toast = useToast()
  const { minute } = useApp() // re-render every minute so "x นาทีก่อน" stays fresh
  void minute
  const navigate = useNavigate()
  if (!sync.enabled)
    return (
      <button
        type="button"
        onClick={() => navigate('/settings#sync')}
        className="relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-fg active:scale-95"
        aria-label="ยังไม่ได้ซิงค์ Google Drive บนเครื่องนี้ – แตะเพื่อเชื่อม"
        title="ยังไม่ได้ซิงค์ Google Drive บนเครื่องนี้ – แตะเพื่อเชื่อม"
      >
        <CloudOff className="h-4 w-4 shrink-0" />
        <span className="hidden whitespace-nowrap sm:inline">ยังไม่ได้ซิงค์</span>
      </button>
    )
  const warn = sync.status === 'needs-auth' || sync.status === 'error'
  const ago = agoText(sync.lastSyncAt)
  const short = sync.status === 'syncing' ? 'กำลังซิงค์…' : sync.status === 'needs-auth' ? 'แตะเพื่อต่ออายุ' : sync.status === 'error' ? 'ซิงค์ไม่สำเร็จ' : `ซิงค์แล้ว ${ago}`
  const label =
    sync.status === 'syncing' ? 'กำลังซิงค์…' : sync.status === 'needs-auth' ? 'แตะเพื่อต่ออายุการซิงค์' : sync.status === 'error' ? `ซิงค์ไม่สำเร็จ: ${sync.error ?? ''}` : `ซิงค์ Google Drive แล้ว ${ago} (แตะเพื่อซิงค์อีกครั้ง)`
  const Icon = sync.status === 'syncing' ? RefreshCw : warn ? CloudAlert : Cloud
  return (
    <button
      type="button"
      className={cn(
        'relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-fg active:scale-95',
        warn && 'text-warning',
      )}
      aria-label={label}
      title={label}
      onClick={() => syncNow({ force: true }).then(() => toast.success('ซิงค์แล้ว'), (e) => toast.error(errorMessage(e)))}
    >
      <Icon className={cn('h-4 w-4 shrink-0', sync.status === 'syncing' && 'animate-spin')} />
      <span className="hidden whitespace-nowrap sm:inline">{short}</span>
      <span className="whitespace-nowrap text-[10px] sm:hidden">{sync.status === 'idle' ? ago.replace(' นาทีก่อน', ' น.').replace(' ชม.ก่อน', ' ชม.') : warn ? '!' : ''}</span>
      {warn && <span className="absolute right-1 top-1.5 h-2 w-2 rounded-full bg-warning" />}
    </button>
  )
}

function HideMoneyToggle() {
  const [hidden, setHidden] = useHideMoney()
  const label = hidden ? 'แสดงยอดเงิน' : 'ซ่อนยอดเงิน'
  return (
    <Button variant="ghost" size="icon" onClick={() => setHidden(!hidden)} aria-label={label} title={label} aria-pressed={hidden}>
      {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </Button>
  )
}

function ThemeToggle() {
  const { settings } = useApp()
  const next = settings.theme === 'dark' ? 'light' : settings.theme === 'light' ? 'system' : 'dark'
  const Icon = settings.theme === 'dark' ? Moon : settings.theme === 'light' ? Sun : Monitor
  const label = { dark: 'ธีมมืด', light: 'ธีมสว่าง', system: 'ตามระบบ' }[settings.theme]
  return (
    <Button variant="ghost" size="icon" onClick={() => updateSettings({ theme: next })} aria-label={`ธีม: ${label} (คลิกเพื่อเปลี่ยน)`} title={label}>
      <Icon className="h-4 w-4" />
    </Button>
  )
}

function QuickAdd() {
  const d = useDialogs()
  const items = [
    { label: 'งาน', hint: 'Task', icon: ListTodo, run: () => d.openTask() },
    { label: 'รายจ่าย', hint: 'Expense', icon: Wallet, run: () => d.openExpense() },
    { label: 'โน้ต', hint: 'Quick note', icon: Brain, run: () => d.openNote({ type: 'note' }) },
    { label: 'ไอเดีย', hint: 'Idea capture', icon: Lightbulb, run: () => d.openNote({ type: 'idea' }) },
    { label: 'เช็กอินสุขภาพ', hint: 'Health', icon: HeartPulse, run: () => d.openHealth() },
    { label: 'เป้าหมาย', hint: 'Goal', icon: Target, run: () => d.openGoal() },
    { label: 'นิสัย', hint: 'Habit', icon: Repeat, run: () => d.openHabit() },
  ]
  return (
    <Popover
      trigger={({ toggle, open }) => (
        <Button variant="primary" onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label="Quick Add" className="max-sm:h-9 max-sm:w-9 max-sm:px-0">
          <Plus className="h-4 w-4" />
          <span className="max-sm:hidden">Quick Add</span>
        </Button>
      )}
      className="w-56 p-1.5"
    >
      {(close) => (
        <div role="menu">
          {items.map((i) => (
            <button
              key={i.label}
              role="menuitem"
              onClick={() => {
                close()
                i.run()
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm text-fg-2 hover:bg-surface-2 hover:text-fg"
            >
              <i.icon className="h-4 w-4 text-muted" />
              <span className="flex-1">{i.label}</span>
              <span className="text-[11px] text-muted">{i.hint}</span>
            </button>
          ))}
          <div className="mt-1 border-t border-border px-2.5 pt-2 pb-1 text-[11px] text-muted">
            ปุ่มลัด: <kbd className="rounded border border-border px-1">N</kbd> เพิ่มงาน
          </div>
        </div>
      )}
    </Popover>
  )
}

function NotificationCenter() {
  const list = useNotifications()
  const navigate = useNavigate()
  const toast = useToast()
  const unread = list?.filter((n) => !n.read).length ?? 0
  const toneDot = { warning: 'bg-warning', info: 'bg-info', success: 'bg-success' }
  return (
    <Popover
      trigger={({ toggle, open }) => (
        <Button variant="ghost" size="icon" onClick={toggle} aria-expanded={open} aria-label={`การแจ้งเตือน ${unread} รายการใหม่`} className="relative">
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      )}
      className="w-[min(92vw,360px)]"
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="text-sm font-semibold">การแจ้งเตือน</span>
            {unread > 0 && (
              <button className="text-xs text-accent hover:underline" onClick={() => markRead(list!.map((n) => n.id)).catch(toast.error)}>
                อ่านทั้งหมด
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto p-1.5">
            {!list ? (
              <p className="p-6 text-center text-sm text-muted">กำลังโหลด…</p>
            ) : list.length === 0 ? (
              <div className="p-8 text-center">
                <CheckCheck className="mx-auto h-6 w-6 text-success" />
                <p className="mt-2 text-sm text-fg">ไม่มีการแจ้งเตือน</p>
                <p className="text-xs text-muted">ทุกอย่างเรียบร้อยดี</p>
              </div>
            ) : (
              list.map((n) => (
                <div key={n.id} className={cn('group relative flex gap-3 rounded-lg p-2.5 hover:bg-surface-2', !n.read && 'bg-accent-soft/40')}>
                  <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', toneDot[n.tone])} />
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      markRead([n.id]).catch(toast.error)
                      close()
                      navigate(n.to)
                    }}
                  >
                    <p className={cn('text-sm', n.read ? 'text-fg-2' : 'font-medium text-fg')}>{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted">{n.body}</p>
                  </button>
                  <button
                    onClick={() => dismiss(n.id).catch(toast.error)}
                    aria-label="ซ่อนการแจ้งเตือน"
                    className="h-6 w-6 shrink-0 rounded text-muted opacity-60 hover:bg-surface-3 hover:text-fg hover:opacity-100"
                  >
                    <X className="mx-auto h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </Popover>
  )
}

function UpdateBanner() {
  const { needRefresh } = usePwa()
  if (!needRefresh) return null
  return (
    <div role="status" className="animate-pop-in fixed inset-x-4 bottom-28 z-[55] mx-auto flex max-w-md items-center gap-3 rounded-xl border border-accent/40 bg-surface px-4 py-3 text-sm shadow-pop lg:bottom-6">
      <span className="flex-1">มีเวอร์ชันใหม่ของแอปพร้อมใช้งาน</span>
      <Button variant="ghost" size="sm" onClick={dismissUpdate}>
        ภายหลัง
      </Button>
      <Button variant="primary" size="sm" onClick={() => applyUpdate()}>
        อัปเดตเลย
      </Button>
    </div>
  )
}

export function Layout() {
  useDeviceReminders()
  const [mobileNav, setMobileNav] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const { today } = useApp()
  const dialogs = useDialogs()
  const location = useLocation()

  useEffect(() => setMobileNav(false), [location.pathname])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const typing = target.closest('input, textarea, select, [contenteditable="true"]')
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((o) => !o)
        return
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[role="dialog"]')) return
      if (e.key === '/') {
        e.preventDefault()
        setSearchOpen(true)
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault()
        dialogs.openTask()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialogs])

  return (
    <div className="flex min-h-full">
      {/* Mobile drawer */}
      {mobileNav && (
        <div className="fixed inset-0 z-40 xl:hidden">
          <div className="animate-fade-in absolute inset-0 bg-black/50" onClick={() => setMobileNav(false)} />
          <aside className="animate-pop-in absolute inset-y-0 left-0 flex w-72 flex-col gap-6 border-r border-border bg-surface px-3 py-5">
            <div className="flex items-center justify-between">
              <Brand />
              <Button variant="ghost" size="icon-sm" onClick={() => setMobileNav(false)} aria-label="ปิดเมนู">
                <X className="h-4 w-4" />
              </Button>
            </div>
            <SidebarNav onNavigate={() => setMobileNav(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 bg-bg/70 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:px-6">
            <Button variant="ghost" size="icon" className="xl:hidden" onClick={() => setMobileNav(true)} aria-label="เปิดเมนู">
              <Menu className="h-5 w-5" />
            </Button>
            <NavLink to="/" className="mr-1 hidden h-9 w-9 shrink-0 place-items-center rounded-full bg-fg text-bg xl:grid" aria-label="Life OS – วันนี้">
              <CheckCheck className="h-4 w-4" strokeWidth={2.5} />
            </NavLink>
            <TopNav />
            <button
              onClick={() => setSearchOpen(true)}
              className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-surface px-3 text-sm text-muted transition-colors hover:border-border-strong sm:max-w-sm xl:w-9 xl:flex-none xl:justify-center xl:px-0"
              aria-label="ค้นหา (Ctrl+K)"
              title="ค้นหา (Ctrl+K)"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="truncate xl:hidden">ค้นหา…</span>
              <kbd className="ml-auto hidden rounded border border-border px-1.5 text-[10px] sm:inline xl:hidden">Ctrl K</kbd>
            </button>
            <div className="ml-auto flex items-center gap-1">
              <span className="mr-2 hidden shrink-0 whitespace-nowrap text-xs text-muted min-[1760px]:inline" title={formatDate(today, 'long')}>
                {formatDate(today, 'weekday')} {formatDate(today, 'short')}
              </span>
              <SyncButton />
              <HideMoneyToggle />
              <ThemeToggle />
              <NotificationCenter />
              <QuickAdd />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-28 sm:px-6 lg:pb-10">
          <div key={location.pathname} className="animate-page">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile bottom nav – floating glass pill */}
      <nav
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto grid max-w-md grid-cols-5 gap-1 rounded-[26px] bg-surface/80 p-1.5 shadow-pop ring-1 ring-border/70 backdrop-blur-xl lg:hidden"
        aria-label="เมนูด่วน"
      >
        {NAV.filter((n) => n.mobile).map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-0.5 rounded-[20px] py-1.5 text-[10px] transition-all duration-300 active:scale-90',
                isActive ? 'bg-fg text-bg shadow-card' : 'text-muted',
              )
            }
          >
            {({ isActive }) => (
              <>
                <n.icon className={cn('h-5 w-5 transition-transform duration-300', isActive && '-translate-y-px scale-110')} strokeWidth={isActive ? 2.25 : 1.75} />
                {n.short}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <QuickMoneyFab />
      <UpdateBanner />
    </div>
  )
}
