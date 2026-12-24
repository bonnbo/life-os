/**
 * Demo data so a new user can explore every module. Deterministic
 * pseudo-random generator → same shape every time.
 */
import { db } from '@/db/db'
import { addDays, today as todayFn } from '@/lib/date'
import { isHabitScheduled } from '@/lib/analytics'
import { createGoal, logGoalProgress, toggleMilestone } from './goals'
import { createHabit, setHabitCount } from './habits'
import { upsertHealthLog } from './health'
import { createNote } from './notes'
import { createTask } from './tasks'
import { createRecurrence } from './recurrences'
import { createGrocery, createPage, createSelfCareItem, createWorkout, setMeal, toggleSelfCare } from './life'

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

export async function loadSampleData() {
  const r = rng(42)
  const t = todayFn()
  const d = (n: number) => addDays(t, n)

  // Habits (started 45 days ago)
  const habitInputs: Parameters<typeof createHabit>[0][] = [
    ({ name: 'นอนให้เพียงพอ (7 ชม.+)', icon: '😴', color: '#338ced', startDate: d(-45) }),
    ({ name: 'ออกกำลังกาย 30 นาที', icon: '🏃', color: '#0aac23', days: [1, 3, 5, 6], startDate: d(-45) }),
    ({ name: 'ดื่มน้ำ', icon: '💧', color: '#00a888', target: 8, unit: 'แก้ว', startDate: d(-45) }),
    ({ name: 'อ่านหนังสือ 15 นาที', icon: '📚', color: '#8b7cf6', startDate: d(-45) }),
    ({ name: 'กาแฟไม่เกิน 1 แก้ว', icon: '☕', color: '#d28e05', isAvoid: true, startDate: d(-30) }),
    ({ name: 'พักสายตาทุกชั่วโมง', icon: '👀', color: '#e24d8b', target: 4, unit: 'ครั้ง', days: [1, 2, 3, 4, 5], startDate: d(-20) }),
  ]
  const habits = []
  for (const h of habitInputs) habits.push(await createHabit(h))
  const probs = [0.75, 0.65, 0.6, 0.55, 0.7, 0.5]
  for (let i = -45; i <= 0; i++) {
    for (const [k, h] of habits.entries()) {
      if (!isHabitScheduled(h, d(i))) continue
      if (i === 0 && k > 2) continue // leave a few for today
      if (r() < probs[k] + i / 200) await setHabitCount(h.id, d(i), h.target > 1 ? (r() < 0.8 ? h.target : Math.ceil(h.target / 2)) : 1)
    }
  }

  // Health (last 40 days)
  let weight = 72.4
  for (let i = -40; i <= -1; i++) {
    if (r() < 0.12) continue
    const sleep = Math.round((5.5 + r() * 3) * 4) / 4
    const energy = Math.max(1, Math.min(10, Math.round(sleep - 2 + r() * 3)))
    weight -= 0.03 + (r() - 0.5) * 0.2
    const exercised = r() < 0.5
    await upsertHealthLog(d(i), {
      sleepHours: sleep,
      sleepQuality: Math.max(1, Math.min(5, Math.round(sleep / 2 - 0.5 + r()))),
      energy,
      focus: Math.max(1, Math.min(10, energy + Math.round(r() * 2 - 1))),
      mentalFatigue: Math.max(1, Math.min(10, 11 - energy + Math.round(r() * 2 - 1))),
      weight: Math.round(weight * 10) / 10,
      exerciseMinutes: exercised ? Math.round(20 + r() * 40) : 0,
      exerciseType: exercised ? (r() < 0.5 ? 'วิ่ง' : 'เวทเทรนนิ่ง') : '',
      restMinutes: Math.round(r() * 30),
      mood: Math.max(1, Math.min(5, Math.round(energy / 2 + r() * 1.5 - 0.5))),
    })
  }

  // Goals
  const g1 = await createGoal(
    { title: 'เก็บเงินฉุกเฉิน 100,000 บาท', horizon: 'mid', category: 'การเงิน', startDate: d(-60), deadline: d(120), progressMode: 'numeric', startValue: 20000, currentValue: 20000, targetValue: 100000, unit: 'บาท' },
  )
  await logGoalProgress(g1.id, { date: d(-30), value: 32000, note: 'โบนัส + ออมรายเดือน' })
  await logGoalProgress(g1.id, { date: d(-2), value: 41000, note: 'ออมรายเดือน' })

  const g2 = await createGoal(
    { title: 'ลดน้ำหนักเหลือ 68 กก.', horizon: 'short', category: 'สุขภาพ', startDate: d(-40), deadline: d(50), progressMode: 'numeric', startValue: 72.4, currentValue: 72.4, targetValue: 68, unit: 'กก.' },
  )
  await logGoalProgress(g2.id, { date: d(-1), value: Math.round(weight * 10) / 10, note: 'ชั่งตอนเช้า' })

  const g3 = await createGoal(
    { title: 'เรียน Power BI ให้ทำ Dashboard ได้เอง', horizon: 'short', category: 'การเรียนรู้', startDate: d(-21), deadline: d(25) },
    ['ดูคอร์สพื้นฐานให้จบ', 'ทำ Data model จากไฟล์ Excel จริง', 'สร้าง Dashboard สต็อกคลังสินค้า', 'นำเสนอทีม'],
  )
  const ms3 = await db.milestones.where('goalId').equals(g3.id).sortBy('order')
  await toggleMilestone(ms3[0])

  const g4 = await createGoal(
    { title: 'สร้างรายได้เสริมจาก Content', horizon: 'long', category: 'อาชีพ', startDate: d(-90), deadline: d(275) },
    ['เลือก niche และแพลตฟอร์ม', 'โพสต์ต่อเนื่อง 12 สัปดาห์', 'มีผู้ติดตาม 1,000 คน', 'รายได้ครั้งแรก'],
  )
  await createGoal({ title: 'อ่านหนังสือให้ได้ 12 เล่มในปีนี้', horizon: 'long', category: 'การเรียนรู้', startDate: d(-200), deadline: d(30), progressMode: 'numeric', startValue: 0, currentValue: 0, targetValue: 12, unit: 'เล่ม' }).then((g) =>
    logGoalProgress(g.id, { date: d(-5), value: 5, note: 'จบเล่มที่ 5' }),
  )

  // Tasks
  const tasks: Parameters<typeof createTask>[0][] = [
    { title: 'ประชุมวางแผนการผลิตสัปดาห์', date: d(0), startTime: '10:00', endTime: '11:00', priority: 'high', category: 'งาน' },
    { title: 'ตรวจสต็อกวัตถุดิบคงเหลือ', date: d(0), priority: 'medium', category: 'งาน', status: 'in_progress' },
    { title: 'เปิด PO วัตถุดิบล็อตใหม่', date: d(0), priority: 'high', category: 'งาน' },
    { title: 'ดูคอร์ส Power BI บทที่ 4', date: d(0), priority: 'medium', category: 'การเรียนรู้', goalId: g3.id },
    { title: 'วิ่ง 5 กม.', date: d(0), startTime: '18:00', endTime: '18:45', priority: 'low', category: 'สุขภาพ' },
    { title: 'อัปเดตรายงาน Inventory ประจำเดือน', date: d(-2), priority: 'high', category: 'งาน' },
    { title: 'โอนเงินเข้าบัญชีออม', date: d(-1), priority: 'medium', category: 'การเงิน', goalId: g1.id },
    { title: 'วางแผน content 4 โพสต์', date: d(1), priority: 'medium', category: 'ส่วนตัว', goalId: g4.id },
    { title: 'ทำ Data model จากไฟล์ Excel', date: d(2), priority: 'medium', category: 'การเรียนรู้', goalId: g3.id },
    { title: 'นัดตรวจสุขภาพประจำปี', date: d(5), priority: 'low', category: 'สุขภาพ' },
    { title: 'จัดโต๊ะทำงานใหม่', priority: 'low', category: 'ส่วนตัว' },
  ]
  for (const x of tasks) await createTask(x)
  // recurring tasks
  await createRecurrence({ title: 'สรุปยอดผลิตประจำวัน', startDate: d(0), freq: 'weekdays', startTime: '08:30', endTime: '09:00', priority: 'high', category: 'งาน' })
  await createRecurrence({ title: 'ประชุมทีมวางแผนการผลิต', startDate: d(0), freq: 'weekly', weekDays: [1], startTime: '13:30', endTime: '14:30', priority: 'medium', category: 'งาน' })
  await createRecurrence({ title: 'ปิดยอดสต็อกคลังสินค้าสิ้นเดือน', startDate: `${d(0).slice(0, 8)}28`, freq: 'monthly', priority: 'high', category: 'งาน' })
  // completed history for stats
  const done = ['ตอบอีเมลซัพพลายเออร์', 'ตรวจรับวัตถุดิบ', 'อัปเดตแผนผลิต', 'สรุปยอดผลิตประจำวัน', 'เช็คงานค้างฝ่ายจัดซื้อ', 'ทำรายงาน KPI']
  for (let i = -13; i <= -1; i++) {
    const n = 2 + Math.floor(r() * 3)
    for (let j = 0; j < n; j++) {
      await createTask({ title: done[Math.floor(r() * done.length)], date: d(i), priority: (['high', 'medium', 'low'] as const)[Math.floor(r() * 3)], category: 'งาน', status: r() < 0.8 ? 'completed' : 'pending' })
    }
  }

  // Notes
  await createNote({ type: 'learning', title: 'สูตร Safety Stock', content: 'Safety Stock = Z × σ(demand) × √Lead time\nใช้ Z = 1.65 สำหรับ service level 95%', tags: ['inventory', 'สูตร'], category: 'การทำงาน', favorite: true, pinnedToDashboard: true })
  await createNote({ type: 'idea', title: 'ทำ Dashboard แจ้งเตือนสต็อกต่ำ', content: 'ดึงข้อมูลจาก Excel ทุกเช้า แล้วแจ้งเตือนรายการที่ต่ำกว่า Reorder point', tags: ['automation', 'power-bi'], category: 'การทำงาน' })
  await createNote({ type: 'knowledge', title: 'หลัก 5 ข้อของ S&OP', content: '1. Demand review\n2. Supply review\n3. Pre-S&OP\n4. Executive S&OP\n5. ติดตามผล', tags: ['planning', 's&op'], category: 'การทำงาน' })
  await createNote({ type: 'note', title: 'ไอเดียของขวัญวันเกิดแม่', content: 'กระเป๋าผ้า / ทริปทะเลสั้นๆ', tags: ['ครอบครัว'], category: 'ส่วนตัว' })
  await createNote({ type: 'learning', title: '', content: 'การจดงานที่ต้องทำก่อนนอนช่วยให้เช้าเริ่มงานได้เร็วขึ้น', tags: ['productivity'], date: d(-1) })

  // Self-care routines + 14 days of check-ins
  const care: [string, string, string?][] = [
    ['ผิวตอนเช้า', 'ล้างหน้า'],
    ['ผิวตอนเช้า', 'เซรั่มวิตามินซี'],
    ['ผิวตอนเช้า', 'กันแดด', 'ทาซ้ำตอนบ่ายถ้าออกแดด'],
    ['ผิวก่อนนอน', 'คลีนซิ่ง'],
    ['ผิวก่อนนอน', 'ล้างหน้า'],
    ['ผิวก่อนนอน', 'ครีมบำรุงกลางคืน'],
    ['ร่างกาย', 'ยืดเหยียด 5 นาที'],
  ]
  const careItems = []
  for (const [group, name, note] of care) careItems.push(await createSelfCareItem({ group, name, note }))
  for (let i = -13; i <= 0; i++) {
    for (const it of careItems) if (r() < (i === 0 ? 0.35 : 0.7)) await toggleSelfCare(it.id, d(i))
  }

  // Workouts (last 4 weeks)
  const kinds: [string, number][] = [['วิ่ง', 35], ['ยิม / เวท', 50], ['โยคะ', 30], ['เดิน', 40]]
  for (let i = -27; i <= 0; i++) {
    if (r() < 0.45 || i === 0) {
      const [type, minutes] = kinds[Math.floor(r() * kinds.length)]
      await createWorkout({ date: d(i), type, minutes: minutes + Math.round(r() * 10), time: i === 0 ? '06:30' : null, distanceKm: type === 'วิ่ง' ? 5 : null })
    }
  }

  // Groceries + meal plan for this week
  const groceries: [string, string, string][] = [
    ['ผักกาดขาว', '1 หัว', 'ผัก & ผลไม้'],
    ['กล้วยหอม', '1 หวี', 'ผัก & ผลไม้'],
    ['อกไก่', '1 กก.', 'เนื้อสัตว์'],
    ['ไข่ไก่', '1 แผง', 'นม & ไข่'],
    ['นมจืด', '2 กล่อง', 'นม & ไข่'],
    ['ข้าวกล้อง', '5 กก.', 'ของแห้ง'],
    ['น้ำยาล้างจาน', '1 ขวด', 'ของใช้'],
  ]
  for (const [name, qty, section] of groceries) await createGrocery({ name, qty, section, done: r() < 0.2 })
  const menu = {
    breakfast: ['ข้าวต้มปลา', 'โอ๊ตมีล + กล้วย', 'ไข่ต้ม + ขนมปังโฮลวีต', 'โจ๊กหมู'],
    lunch: ['ข้าวผัดกะเพราไก่', 'สลัดอกไก่', 'ก๋วยเตี๋ยวเรือ', 'ข้าวมันไก่'],
    dinner: ['แกงจืดเต้าหู้', 'ปลานึ่งมะนาว', 'ต้มยำกุ้ง', 'ผัดผักรวม'],
  } as const
  for (let i = -2; i <= 4; i++) {
    for (const slot of ['breakfast', 'lunch', 'dinner'] as const) {
      if (r() < 0.75) await setMeal(d(i), slot, menu[slot][Math.floor(r() * 4)])
    }
  }

  // Notebook pages
  await createPage({
    title: 'บันทึกประชุมวางแผนการผลิตประจำสัปดาห์',
    html: '<h2>สรุป</h2><ul><li>ยอดผลิตสัปดาห์ก่อน <b>96%</b> ของแผน</li><li>วัตถุดิบ A ต่ำกว่า Safety Stock — <mark>ต้องเปิด PO ภายในวันพุธ</mark></li></ul><h2>Action items</h2><ol><li>อัปเดต MPS สัปดาห์หน้า</li><li>คุยกับจัดซื้อเรื่อง Lead time ใหม่</li></ol>',
  })
  await createPage({ title: 'ไอเดียปรับปรุง Dashboard คลังสินค้า', html: '<p>เพิ่มกราฟ <i>Days of Supply</i> แยกตามกลุ่มสินค้า และแจ้งเตือนเมื่อสินค้าคงคลังต่ำกว่าจุดสั่งซื้อ</p><blockquote>เริ่มจากสินค้า Top 20 ก่อน</blockquote>' })
}
