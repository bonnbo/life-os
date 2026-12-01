# Personal Life OS

ระบบจัดการชีวิตส่วนตัวแบบ local-first: Dashboard · Tasks & Planner · Habit Tracker · Life Goals · Health & Brain Care · Second Brain · Weekly Review

## เริ่มใช้งาน

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest + fake-indexeddb)
npm run build      # production build → dist/ (เป็น static ไฟล์ วางบน hosting ไหนก็ได้)
```

ครั้งแรกเข้า **Settings → โหลดตัวอย่าง** เพื่อดูทุกโมดูลพร้อมข้อมูล

## Tech stack

| ชั้น | เทคโนโลยี | เหตุผล |
|---|---|---|
| UI | React 19 + TypeScript (strict) + Tailwind v4 | ดูแลต่อง่าย, type-safe |
| ข้อมูล | IndexedDB ผ่าน Dexie + `useLiveQuery` | ข้อมูลส่วนตัวอยู่ในเครื่อง, ไม่หายเมื่อรีเฟรช/ปิดเบราว์เซอร์, UI อัปเดตอัตโนมัติ |
| Validation | Zod | ใช้ schema เดียวกันทั้งฟอร์ม, service และการ import |
| Charts | Recharts | |
| Routing | React Router (HashRouter) | deploy เป็น static ได้โดยไม่ต้องตั้งค่า server |

## โครงสร้าง

```
src/
  domain/      schemas.ts (Zod schema + types ของทุก entity), labels.ts
  db/          db.ts – Dexie schema (เพิ่ม version ใหม่เมื่อเปลี่ยน schema)
  services/    CRUD + validation ต่อโมดูล, backup.ts (export/import/snapshot), sample.ts
  lib/         date.ts (time zone), analytics.ts (คำนวณล้วน มี test), utils.ts
  ai/          AIProvider interface, context builder, rule-based provider (ดู ai/README.md)
  app/         AppProvider (settings/theme/วันนี้), DialogProvider, Layout, GlobalSearch, nav.ts
  components/  ui/ (design system), feedback (toast + confirm), charts, ErrorBoundary
  features/    dashboard, tasks, habits, goals, health, notes, review, settings, notifications
```

**เพิ่มโมดูลใหม่:** เพิ่ม schema ใน `domain/schemas.ts` → ตารางใน `db/db.ts` (version ใหม่) + `DATA_TABLES` → service → หน้าใน `features/` → เพิ่มใน `app/nav.ts` และ route ใน `App.tsx` → schema ใน `TABLE_SCHEMAS` ของ `services/backup.ts`

## หลักการด้านข้อมูล

- วันที่เก็บเป็น `YYYY-MM-DD` ตาม time zone ที่ตั้งไว้ (Settings), timestamp เก็บเป็น ISO UTC
- ทุกการเขียนผ่าน Zod schema; import ตรวจทุกแถวก่อนเขียน ถ้ามีแถวผิดจะไม่เขียนอะไรเลย
- Snapshot อัตโนมัติวันละครั้ง (เก็บ 7 วัน) + ก่อน import/ล้างข้อมูลทุกครั้ง → กู้คืนได้จาก Settings
- ขอ `navigator.storage.persist()` เพื่อลดโอกาสที่เบราว์เซอร์ล้างข้อมูล
- ลบข้อมูลต้องยืนยันก่อน และมีปุ่ม "เลิกทำ"
- แจ้งเตือนให้ Export สำรองถ้าไม่ได้สำรองเกิน 14 วัน

## ปุ่มลัด

`Ctrl/⌘ K` หรือ `/` ค้นหา · `N` เพิ่มงาน · `Ctrl/⌘ Enter` บันทึกโน้ต · `Esc` ปิดหน้าต่าง
