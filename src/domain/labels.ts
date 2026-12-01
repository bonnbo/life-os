import type { GoalHealth } from '@/lib/analytics'
import type { GoalHorizon, GoalStatus, NoteType, Priority, TaskStatus } from './schemas'

export const PRIORITY_LABEL: Record<Priority, string> = { high: 'สูง', medium: 'กลาง', low: 'ต่ำ' }
export const STATUS_LABEL: Record<TaskStatus, string> = {
  pending: 'รอทำ',
  in_progress: 'กำลังทำ',
  completed: 'เสร็จแล้ว',
}
export const HORIZON_LABEL: Record<GoalHorizon, string> = {
  short: 'ระยะสั้น',
  mid: 'ระยะกลาง',
  long: 'ระยะยาว',
}
export const HORIZON_HINT: Record<GoalHorizon, string> = {
  short: '≤ 3 เดือน',
  mid: '3–12 เดือน',
  long: '1 ปีขึ้นไป',
}
export const GOAL_STATUS_LABEL: Record<GoalStatus, string> = {
  active: 'กำลังดำเนินการ',
  paused: 'พักไว้',
  completed: 'สำเร็จ',
  abandoned: 'ยกเลิก',
}
export const GOAL_HEALTH_LABEL: Record<GoalHealth, string> = {
  completed: 'สำเร็จแล้ว',
  on_track: 'ตามแผน',
  at_risk: 'เสี่ยงล่าช้า',
  behind: 'ล่าช้า',
  overdue: 'เลยกำหนด',
  no_deadline: 'ไม่มี deadline',
  inactive: 'ไม่ได้ดำเนินการ',
}
export const NOTE_TYPE_LABEL: Record<NoteType, string> = {
  note: 'โน้ต',
  idea: 'ไอเดีย',
  learning: 'สิ่งที่เรียนรู้',
  knowledge: 'คลังความรู้',
}
