/**
 * Local rule-based "coach". Deterministic heuristics over LifeContext.
 * Runs fully offline – this is the default provider in v1.
 * Wording is deliberately non-medical: it describes patterns, never diagnoses.
 */
import { addDays, diffDays, timeToMinutes } from '@/lib/date'
import { pct, round } from '@/lib/utils'
import type { AIProvider, Insight, LifeContext, PrioritizedTask, ScheduleSuggestion } from '../types'

const PRIORITY_WEIGHT = { high: 50, medium: 25, low: 10 } as const

function minutesToTime(m: number) {
  const h = Math.floor(m / 60)
  const mm = m % 60
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function scoreTask(t: LifeContext['tasks']['open'][number], ref: string): PrioritizedTask {
  const reasons: string[] = []
  let score = PRIORITY_WEIGHT[t.priority]
  reasons.push(`ความสำคัญ${t.priority === 'high' ? 'สูง' : t.priority === 'medium' ? 'กลาง' : 'ต่ำ'}`)
  if (t.date) {
    const d = diffDays(ref, t.date)
    if (d < 0) {
      score += 40 + Math.min(20, -d * 2)
      reasons.push(`เลยกำหนด ${-d} วัน`)
    } else if (d === 0) {
      score += 30
      reasons.push('ครบกำหนดวันนี้')
    } else if (d <= 2) {
      score += 18
      reasons.push('ใกล้ครบกำหนด')
    } else if (d <= 7) {
      score += 8
    }
  }
  if (t.status === 'in_progress') {
    score += 12
    reasons.push('เริ่มทำไปแล้ว')
  }
  if (t.goalLinked) {
    score += 10
    reasons.push('เชื่อมกับเป้าหมาย')
  }
  return { taskId: t.id, score, reasons }
}

export const ruleBasedProvider: AIProvider = {
  id: 'local-rules',
  name: 'Life Coach (ในเครื่อง)',
  local: true,

  async prioritizeTasks(ctx) {
    return ctx.tasks.open.map((t) => scoreTask(t, ctx.today)).sort((a, b) => b.score - a.score)
  },

  async suggestSchedule(ctx, opts = {}) {
    const dayStart = timeToMinutes(opts.dayStart ?? '08:00')
    const dayEnd = timeToMinutes(opts.dayEnd ?? '20:00')
    const nowParts = ctx.nowTime.split(':').map(Number)
    const nowMin = Math.ceil((nowParts[0] * 60 + nowParts[1]) / 15) * 15
    const todays = ctx.tasks.open.filter((t) => t.date === ctx.today)
    const busy = todays
      .filter((t) => t.startTime)
      .map((t) => {
        const s = timeToMinutes(t.startTime!)
        return [s, t.endTime ? timeToMinutes(t.endTime) : s + 30] as [number, number]
      })
      .sort((a, b) => a[0] - b[0])
    const candidates = (await this.prioritizeTasks(ctx))
      .map((p) => todays.find((t) => t.id === p.taskId))
      .filter((t): t is NonNullable<typeof t> => !!t && !t.startTime)
    const out: ScheduleSuggestion[] = []
    let cursor = Math.max(dayStart, nowMin)
    for (const t of candidates) {
      const dur = t.priority === 'high' ? 60 : t.priority === 'medium' ? 45 : 30
      // find first gap ≥ dur after cursor
      let start = cursor
      for (const [s, e] of [...busy].sort((a, b) => a[0] - b[0])) {
        if (start + dur <= s) break
        if (start < e) start = e
      }
      if (start + dur > dayEnd) break
      out.push({ taskId: t.id, title: t.title, startTime: minutesToTime(start), endTime: minutesToTime(start + dur) })
      busy.push([start, start + dur + 10]) // 10-minute buffer
      cursor = start + dur + 10
    }
    return out
  },

  async generateInsights(ctx) {
    const out: Insight[] = []
    const add = (i: Omit<Insight, 'id'>) => out.push({ ...i, id: `${i.kind}-${out.length}` })

    // --- tasks
    if (ctx.tasks.overdue > 0) {
      add({
        kind: 'priority',
        tone: 'warning',
        title: `มีงานเลยกำหนด ${ctx.tasks.overdue} งาน`,
        body: 'ลองเลือกงานที่สำคัญที่สุด 1–2 งานมาทำวันนี้ แล้วย้ายวันหรือตัดงานที่ไม่จำเป็นออก',
        action: { label: 'ดูงานเลยกำหนด', to: '/planner?filter=overdue' },
      })
    }
    if (ctx.tasks.todayOpen >= 8) {
      add({
        kind: 'schedule',
        tone: 'info',
        title: 'วันนี้งานค่อนข้างแน่น',
        body: `มีงานค้าง ${ctx.tasks.todayOpen} งานในวันนี้ ลองใช้ "จัดลำดับอัจฉริยะ" แล้วเลื่อนงานความสำคัญต่ำไปวันอื่น`,
        action: { label: 'เปิด Planner', to: '/planner?sort=smart' },
      })
    }
    if (ctx.tasks.rate !== null && ctx.tasks.previousRate !== null) {
      const delta = ctx.tasks.rate - ctx.tasks.previousRate
      if (Math.abs(delta) >= 0.15) {
        add({
          kind: 'behavior',
          tone: delta > 0 ? 'positive' : 'info',
          title: delta > 0 ? 'ทำงานสำเร็จมากขึ้นกว่าช่วงก่อน' : 'อัตราทำงานสำเร็จลดลง',
          body: `อัตราความสำเร็จ ${pct(ctx.tasks.rate)} เทียบกับ ${pct(ctx.tasks.previousRate)} ในช่วงก่อนหน้า${
            delta < 0 ? ' — อาจตั้งงานต่อวันให้น้อยลงเพื่อให้ทำได้จริง' : ''
          }`,
        })
      }
    }

    // --- habits
    const streaky = [...ctx.habits].sort((a, b) => b.currentStreak - a.currentStreak)[0]
    if (streaky && streaky.currentStreak >= 3) {
      add({
        kind: 'behavior',
        tone: 'positive',
        title: `🔥 "${streaky.name}" ต่อเนื่อง ${streaky.currentStreak} ครั้ง`,
        body: streaky.doneToday || !streaky.scheduledToday ? 'รักษาจังหวะนี้ไว้นะ!' : 'อย่าลืมเช็กอินวันนี้เพื่อรักษาสถิติ',
        action: { label: 'ไปที่ Habits', to: '/habits' },
      })
    }
    const weak = ctx.habits.filter((h) => h.rate14 !== null && h.rate14 < 0.5).sort((a, b) => a.rate14! - b.rate14!)[0]
    if (weak) {
      add({
        kind: 'coach',
        tone: 'info',
        title: `"${weak.name}" ทำได้ ${pct(weak.rate14!)} ใน 14 วัน`,
        body: 'ลองลดเป้าให้เล็กลง (เช่น 5 นาที) หรือผูกกับกิจวัตรที่ทำอยู่แล้ว จะช่วยให้ทำได้สม่ำเสมอขึ้น',
        action: { label: 'ปรับนิสัย', to: '/habits' },
      })
    }

    // --- goals
    const late = ctx.goals.filter((g) => g.health === 'behind' || g.health === 'overdue')
    if (late.length) {
      add({
        kind: 'coach',
        tone: 'warning',
        title: `เป้าหมายล่าช้า ${late.length} รายการ`,
        body: `${late.map((g) => `"${g.title}"`).slice(0, 3).join(', ')} — แบ่ง milestone ถัดไปให้เล็กลง หรือปรับ deadline ให้สมจริง`,
        action: { label: 'ดูเป้าหมาย', to: '/goals' },
      })
    }

    // --- health (descriptive, non-medical)
    const h = ctx.health
    if (!ctx.checkedInHealthToday) {
      add({
        kind: 'health',
        tone: 'info',
        title: 'ยังไม่ได้เช็กอินสุขภาพวันนี้',
        body: 'ใช้เวลาไม่ถึง 1 นาที — ข้อมูลยิ่งครบ การวิเคราะห์แนวโน้มยิ่งแม่นขึ้น',
        action: { label: 'เช็กอินเลย', to: '/health?checkin=1' },
      })
    }
    if (h.days >= 3 && h.sleepHours !== null && h.sleepHours < 7) {
      add({
        kind: 'health',
        tone: 'info',
        title: `นอนเฉลี่ย ${round(h.sleepHours)} ชม./คืน ในช่วงนี้`,
        body: 'ต่ำกว่าเป้าหมายทั่วไปที่ 7 ชม. ลองตั้งเวลาเข้านอนให้เร็วขึ้น 15–30 นาที',
      })
    }
    if (h.days >= 3 && h.mentalFatigue !== null && h.mentalFatigue >= 7) {
      add({
        kind: 'health',
        tone: 'warning',
        title: 'ความเหนื่อยล้าทางความคิดค่อนข้างสูง',
        body: `เฉลี่ย ${round(h.mentalFatigue)}/10 — ลองเพิ่มช่วงพักสั้นๆ ระหว่างวันหรือลดงานที่ไม่เร่งด่วน`,
      })
    }
    const se = ctx.sleepEnergy
    if ((se.strength === 'moderate' || se.strength === 'strong') && se.r! > 0 && se.energyWhenGoodSleep !== null && se.energyWhenShortSleep !== null) {
      add({
        kind: 'behavior',
        tone: 'positive',
        title: 'การนอนดูสัมพันธ์กับพลังงานของคุณ',
        body: `วันที่นอน ≥ ${se.threshold} ชม. พลังงานเฉลี่ย ${round(se.energyWhenGoodSleep)} เทียบกับ ${round(se.energyWhenShortSleep)} (จาก ${se.n} วัน · เป็นข้อสังเกตเชิงสถิติ ไม่ใช่การวินิจฉัย)`,
        action: { label: 'ดูแนวโน้ม', to: '/health' },
      })
    }

    if (!out.length) {
      add({
        kind: 'coach',
        tone: 'positive',
        title: 'ทุกอย่างดูดีเลย',
        body: 'ไม่มีเรื่องที่ต้องกังวลตอนนี้ — เพิ่มงาน นิสัย และเช็กอินสุขภาพต่อเนื่องเพื่อรับคำแนะนำที่ตรงขึ้น',
      })
    }
    const order = { warning: 0, info: 1, positive: 2 }
    return out.sort((a, b) => order[a.tone] - order[b.tone])
  },

  async summarizeWeek(ctx) {
    const highlights: string[] = []
    const improvements: string[] = []
    const t = ctx.tasks
    if (t.total) highlights.push(`ทำงานเสร็จ ${t.done}/${t.total} งาน (${pct(t.rate ?? 0)})`)
    const bestHabit = [...ctx.habits].filter((x) => x.rate14 !== null).sort((a, b) => b.rate14! - a.rate14!)[0]
    if (bestHabit && bestHabit.rate14! >= 0.7) highlights.push(`นิสัยที่ทำได้ดีที่สุด: ${bestHabit.name} (${pct(bestHabit.rate14!)})`)
    const onTrack = ctx.goals.filter((g) => g.health === 'on_track')
    if (onTrack.length) highlights.push(`เป้าหมายที่เป็นไปตามแผน ${onTrack.length} รายการ`)
    if (ctx.health.exerciseDays) highlights.push(`ออกกำลังกาย ${ctx.health.exerciseDays} วัน รวม ${ctx.health.exerciseMinutes} นาที`)

    if (t.rate !== null && t.rate < 0.6) improvements.push('ตั้งจำนวนงานต่อวันให้น้อยลง และเลือก 3 งานสำคัญต่อวัน')
    if (t.overdue) improvements.push(`เคลียร์หรือย้ายงานเลยกำหนด ${t.overdue} งาน`)
    const weakHabits = ctx.habits.filter((x) => x.rate14 !== null && x.rate14 < 0.5)
    if (weakHabits.length) improvements.push(`ปรับเป้านิสัยให้ง่ายขึ้น: ${weakHabits.map((x) => x.name).slice(0, 3).join(', ')}`)
    const late = ctx.goals.filter((g) => g.health === 'behind' || g.health === 'overdue' || g.health === 'at_risk')
    if (late.length) improvements.push(`วาง milestone ถัดไปให้ชัดสำหรับ: ${late.map((g) => g.title).slice(0, 3).join(', ')}`)
    if (ctx.health.sleepHours !== null && ctx.health.sleepHours < 7) improvements.push('เพิ่มเวลานอนให้ใกล้ 7 ชม. ขึ้น')
    if (ctx.health.days < 4) improvements.push('เช็กอินสุขภาพให้สม่ำเสมอขึ้น (อย่างน้อย 5 วัน/สัปดาห์)')
    return { highlights, improvements }
  },
}

// Small helper for tests and UI: the "next" 7-day window
export function nextWeekRange(ctx: LifeContext) {
  return { from: addDays(ctx.period.to, 1), to: addDays(ctx.period.to, 7) }
}
