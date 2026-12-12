import { Brain, Briefcase, Dumbbell, ShoppingBasket, Sparkles, Sun, CalendarCheck, HeartPulse, LayoutDashboard, ListTodo, Repeat, Settings, Target, Wallet, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  short: string
  icon: LucideIcon
  keywords: string
}

/** Single source of truth for modules – add a new module here + a route in App.tsx. */
export const NAV: NavItem[] = [
  { to: '/', label: 'Today', short: 'วันนี้', icon: Sun, keywords: 'today วันนี้ หน้าหลัก home routine tracker' },
  { to: '/work', label: 'Work', short: 'งาน', icon: Briefcase, keywords: 'work งาน agenda งานค้าง carried over' },
  { to: '/planner', label: 'Tasks & Planner', short: 'แผน', icon: ListTodo, keywords: 'task planner งาน ปฏิทิน calendar' },
  { to: '/money', label: 'รายรับ-รายจ่าย', short: 'เงิน', icon: Wallet, keywords: 'money เงิน รายจ่าย รายรับ งบ budget expense สลิป slip' },
  { to: '/habits', label: 'Habit Tracker', short: 'นิสัย', icon: Repeat, keywords: 'habit นิสัย streak' },
  { to: '/selfcare', label: 'Self-care', short: 'ดูแลตัวเอง', icon: Sparkles, keywords: 'self-care skincare ผิว รูทีน routine ดูแลตัวเอง' },
  { to: '/fitness', label: 'Fitness', short: 'ออกกำลัง', icon: Dumbbell, keywords: 'fitness workout ออกกำลังกาย วิ่ง ยิม gym' },
  { to: '/groceries', label: 'Groceries & Meals', short: 'ซื้อของ', icon: ShoppingBasket, keywords: 'grocery ซื้อของ meal อาหาร มื้อ เมนู' },
  { to: '/dashboard', label: 'Life Dashboard', short: 'ภาพรวม', icon: LayoutDashboard, keywords: 'dashboard ภาพรวม' },
  { to: '/goals', label: 'Life Goals', short: 'เป้าหมาย', icon: Target, keywords: 'goal เป้าหมาย milestone' },
  { to: '/health', label: 'Health & Brain', short: 'สุขภาพ', icon: HeartPulse, keywords: 'health สุขภาพ นอน sleep energy พลังงาน' },
  { to: '/brain', label: 'Second Brain', short: 'โน้ต', icon: Brain, keywords: 'note โน้ต idea ไอเดีย ความรู้ knowledge' },
  { to: '/review', label: 'Weekly Review', short: 'ทบทวน', icon: CalendarCheck, keywords: 'review ทบทวน สัปดาห์ weekly' },
  { to: '/settings', label: 'Settings', short: 'ตั้งค่า', icon: Settings, keywords: 'settings ตั้งค่า backup export import สำรอง' },
]
