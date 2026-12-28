import type { LifeWheel } from '@/domain/schemas'

type Area = LifeWheel['areas'][number]

export function wheelAverage(areas: Area[], scores: Record<string, number>): number | null {
  const vals = areas.map((a) => scores[a.id]).filter((v): v is number => typeof v === 'number')
  return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null
}

export function wheelExtremes(areas: Area[], scores: Record<string, number>) {
  const rated = areas.filter((a) => typeof scores[a.id] === 'number')
  const sorted = [...rated].sort((a, b) => scores[a.id] - scores[b.id])
  return { low: sorted[0] ?? null, high: sorted[sorted.length - 1] ?? null, unfilled: areas.length - rated.length }
}

/** The snapshot to compare against: the latest one saved before today (or the only one). */
export function previousSnapshot(w: LifeWheel, today: string) {
  const before = w.history.filter((h) => h.date < today)
  return before[before.length - 1] ?? null
}

/** Save the current scores as today's snapshot (replacing one already saved today). */
export function saveSnapshot(w: LifeWheel, today: string): LifeWheel {
  const history = [...w.history.filter((h) => h.date !== today), { date: today, scores: { ...w.scores } }].sort((a, b) => a.date.localeCompare(b.date)).slice(-36)
  return { ...w, history }
}

export const TIPS: Record<string, string> = {
  work: 'ลองเลือก 1 เรื่องงานที่ค้างใจที่สุด แล้วปักเป็น “3 เรื่องสำคัญ” พรุ่งนี้',
  money: 'ลองตั้งงบรายหมวดในหน้าเงิน แล้วดูแถบสีว่าหมวดไหนใกล้เกิน',
  health: 'เริ่มง่าย ๆ ด้วยนิสัย “ดื่มน้ำ 8 แก้ว” หรือเดิน 15 นาทีทุกวัน',
  family: 'นัดกินข้าวกับครอบครัวสักมื้อในสัปดาห์นี้ แล้วใส่ในปฏิทินไว้เลย',
  love: 'ทักหาคนที่คิดถึงสักคนวันนี้ แค่ข้อความเดียวก็ช่วยได้',
  growth: 'ตั้งนิสัย “อ่านหนังสือ 10 หน้า” หรือเรียนอะไรใหม่ ๆ วันละนิด',
  fun: 'ช่องนี้ต้องการคุณที่สุด! ใส่เวลาเล่นหรือพักผ่อนลงปฏิทินแบบจริงจังสักช่อง',
  mind: 'ลองบันทึกอารมณ์ทุกวัน และหาเวลาเงียบ ๆ ให้ตัวเองวันละ 5 นาที',
}
