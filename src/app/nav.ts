import { BookOpen, Brain, Briefcase, CalendarDays, Dumbbell, ShoppingBasket, Sparkles, Sun, CalendarCheck, HeartPulse, LayoutDashboard, ListTodo, Repeat, Settings, Smile, Sprout, Target, Disc3, Wallet, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  short: string
  icon: LucideIcon
  keywords: string
  /** shown as a pill in the desktop top bar (others go under “เพิ่มเติม”) */
  primary?: boolean
  /** shown in the phone bottom bar */
  mobile?: boolean
}

/** Single source of truth for modules – add a new module here + a route in App.tsx. */
export const NAV: NavItem[] = [
  { to: '/', label: 'Today', short: 'วันนี้', icon: Sun, keywords: 'today วันนี้ หน้าหลัก home routine tracker', primary: true, mobile: true },
  { to: '/work', label: 'Work', short: 'งาน', icon: Briefcase, keywords: 'work งาน agenda งานค้าง carried over', primary: true, mobile: true },
  { to: '/calendar', label: 'Calendar', short: 'ปฏิทิน', icon: CalendarDays, keywords: 'calendar ปฏิทิน เดือน month', primary: true, mobile: true },
  { to: '/groceries', label: 'Groceries', short: 'ซื้อของ', icon: ShoppingBasket, keywords: 'grocery ซื้อของ meal อาหาร มื้อ เมนู', primary: true },
  { to: '/selfcare', label: 'Self-care', short: 'ดูแลตัวเอง', icon: Sparkles, keywords: 'self-care skincare ผิว รูทีน routine ดูแลตัวเอง', primary: true },
  { to: '/fitness', label: 'Fitness', short: 'ออกกำลัง', icon: Dumbbell, keywords: 'fitness workout ออกกำลังกาย วิ่ง ยิม gym', primary: true },
  { to: '/notebook', label: 'Notebook', short: 'สมุด', icon: BookOpen, keywords: 'notebook สมุด เขียน page หน้า บันทึก', primary: true },
  { to: '/money', label: 'Money', short: 'เงิน', icon: Wallet, keywords: 'money เงิน รายจ่าย รายรับ งบ budget expense สลิป slip', primary: true, mobile: true },
  { to: '/planner', label: 'Tasks & Planner', short: 'แผน', icon: ListTodo, keywords: 'task planner งาน ปฏิทิน calendar' },
  { to: '/habits', label: 'Habit Tracker', short: 'นิสัย', icon: Repeat, keywords: 'habit นิสัย streak', mobile: true },
  { to: '/dashboard', label: 'Life Dashboard', short: 'ภาพรวม', icon: LayoutDashboard, keywords: 'dashboard ภาพรวม' },
  { to: '/goals', label: 'Life Goals', short: 'เป้าหมาย', icon: Target, keywords: 'goal เป้าหมาย milestone' },
  { to: '/garden', label: 'My Garden', short: 'สวน', icon: Sprout, keywords: 'garden สวน level เลเวล xp เกม game ต้นไม้' },
  { to: '/wheel', label: 'Life Wheel', short: 'วงล้อ', icon: Disc3, keywords: 'life wheel วงล้อชีวิต สมดุล balance คะแนน ด้านต่าง ๆ' },
  { to: '/mood', label: 'Mood Diary', short: 'อารมณ์', icon: Smile, keywords: 'mood อารมณ์ ความรู้สึก feeling diary ไดอารี่ emoji' },
  { to: '/health', label: 'Health & Brain', short: 'สุขภาพ', icon: HeartPulse, keywords: 'health สุขภาพ นอน sleep energy พลังงาน' },
  { to: '/brain', label: 'Second Brain', short: 'โน้ต', icon: Brain, keywords: 'note โน้ต idea ไอเดีย ความรู้ knowledge' },
  { to: '/review', label: 'Weekly Review', short: 'ทบทวน', icon: CalendarCheck, keywords: 'review ทบทวน สัปดาห์ weekly' },
  { to: '/settings', label: 'Settings', short: 'ตั้งค่า', icon: Settings, keywords: 'settings ตั้งค่า backup export import สำรอง' },
]
