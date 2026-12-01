# AI integration

ทุกฟีเจอร์ AI เรียกผ่าน `getProvider()` ซึ่งคืน `AIProvider` (ดู `types.ts`):

| method | ใช้ที่ |
|---|---|
| `generateInsights(ctx)` | Dashboard → AI Life Coach |
| `prioritizeTasks(ctx)` | Planner → จัดลำดับอัจฉริยะ |
| `suggestSchedule(ctx)` | Planner (มุมมองวัน) → แนะนำช่วงเวลา |
| `summarizeWeek(ctx)` | Weekly Review → สรุปอัตโนมัติ |

v1 ใช้ `providers/ruleBased.ts` (ทำงานในเครื่อง ไม่มีข้อมูลออกนอกอุปกรณ์)

`LifeContext` (สร้างโดย `buildLifeContext`) เป็นข้อมูลสรุปที่ serialize ได้ —
ส่งให้ LLM ได้ทันทีโดยไม่ต้องส่งข้อมูลดิบทั้งหมด

## เพิ่ม LLM provider

1. สร้าง backend proxy ของตัวเอง (อย่าเก็บ API key ในเบราว์เซอร์)
2. สร้าง `providers/remote.ts` ที่ implement `AIProvider` แล้ว `fetch('/api/ai/insights', { body: JSON.stringify(ctx) })`
3. `registerProvider(remoteProvider)` และ `setActiveProvider('remote')` (เช่นผ่านหน้า Settings)
4. เก็บผลลัพธ์ที่อยากเก็บประวัติไว้ในตาราง `aiInsights` (มี schema เตรียมไว้แล้ว)
5. ให้ผู้ใช้ยินยอมก่อนส่งข้อมูลออกนอกเครื่องเสมอ
