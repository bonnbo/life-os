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

## หน้า Today (หน้าแรก)

`features/today/` — หน้าแรกสไตล์ routine tracker โทนอบอุ่น: % ความคืบหน้าของวัน (กองหินแยกตามหมวด: ตารางเวลา / งาน / นิสัย / เช็กอินสุขภาพ),
แถบสัปดาห์พร้อมวงแหวนความคืบหน้ารายวัน (กดเลือกวันได้), การ์ดตามหมวดงาน, ตารางเวลา, Trackers (นิสัย + หยดน้ำสำหรับนิสัยแบบนับจำนวน),
กำลังจะมาถึง, Reminders (งานที่ไม่มีวันที่) และสุขภาพ · Dashboard เดิมย้ายไปที่ `/dashboard` · ตัวคำนวณอยู่ใน `todayStats.ts` (มี test)

## Work · Self-care · Fitness · Groceries

- **Work** (`features/work/`): agenda ของหมวด "งาน" รายวัน + เพิ่มงานเร็วพร้อมเลือกความสำคัญ, งานค้าง (Carried over) ย้ายมาวันนี้ทีละงาน/ทั้งหมด, 7 วันข้างหน้า, งานที่ไม่มีวันที่
- **Self-care** (`features/selfcare/`): รูทีนแยกกลุ่ม (ผิวเช้า/ก่อนนอน/…) ติ๊กรายวัน + จุดย้อนหลัง 7 วัน
- **Fitness** (`features/fitness/`): บันทึกการออกกำลัง (ประเภท/นาที/ระยะ/ความหนัก), กราฟรายวันของสัปดาห์, ปฏิทิน Training days
- **Groceries & Meals** (`features/groceries/`): รายการซื้อของแยกหมวด + แผนมื้อเช้า/กลางวัน/เย็นทั้งสัปดาห์
- หน้า Today ดึง Fitness และ Self-care มาแสดงในการ์ดหมวด และนับ Self-care ใน % ของวัน
- ฐานข้อมูล v4: `selfCareItems`, `selfCareLogs`, `workouts`, `groceryItems`, `meals` (อยู่ใน backup/import ด้วย)

## Calendar · Notebook · Money · เมนูด้านบน

- **Calendar** (`features/calendar/`): ปฏิทินรายเดือนแบบเต็มจอ แสดงงานตามความสำคัญ, วันออกกำลัง, วันครบกำหนดเป้าหมาย คลิกวันเพื่อเพิ่มงาน + ไฮไลต์และสรุปเดือน
- **Notebook** (`features/notebook/`): หน้าโน้ตแบบ rich text (หัวข้อ, ตัวหนา/เอียง, ไฮไลต์, list, quote) บันทึกอัตโนมัติ ปักหมุดได้ HTML ผ่าน `lib/sanitize.ts` (allow-list) ทุกครั้งก่อนบันทึก/แสดง
- **Money**: การ์ด hero "เหลือใช้เดือนนี้" พร้อมแถบสัดส่วนตามหมวด
- จอกว้าง (xl+) ใช้เมนูแท็บแนวนอนด้านบน + เมนู "เพิ่มเติม" แทน sidebar
- ฐานข้อมูล v5: `pages`

## ซิงค์ระหว่างเครื่อง (Google Drive)

- โค้ดอยู่ใน `src/sync/`: `google.ts` (Google Identity Services + Drive API), `merge.ts` (กติการวมข้อมูล, มีเทสต์), `sync.ts` (ตัวสั่งงาน + สถานะ)
- เก็บไฟล์ `lifeos-sync.json` ไว้ในโฟลเดอร์ซ่อน `appDataFolder` ของ Drive ผู้ใช้ (scope `drive.appdata`) ไม่มี backend
- รวมข้อมูลตาม id + natural key (เช่น habit log ต่อวัน, งานประจำ `seriesId|seriesDate`), อันที่ `updatedAt` ใหม่กว่าชนะ
- การลบถูกบันทึกเป็น tombstone (ตาราง `tombstones`, db v6) เก็บ 90 วัน เพื่อไม่ให้ข้อมูลที่ลบแล้วเด้งกลับ
- ไม่ซิงค์: settings, notificationState, aiInsights (แยกตามเครื่อง)
- Client ID: ตั้งด้วย `VITE_GOOGLE_CLIENT_ID` ตอน build หรือใส่ในหน้า Settings → ตั้งค่าขั้นสูง
- Google Cloud: เปิด Drive API + Google Sheets API, OAuth client แบบ Web application, Authorized JavaScript origin = origin ของเว็บ (เช่น `https://<user>.github.io`)

### Life OS Inbox (Google Sheet)

- `src/sync/inbox.ts` + `inboxParse.ts`: แอปสร้าง Google Sheet "Life OS Inbox" (scope `drive.file` = เห็นเฉพาะไฟล์ที่แอปสร้าง) แล้วทุกครั้งที่ซิงค์จะอ่านแถวใหม่ในแท็บ `Inbox`
- คอลัมน์: ประเภท · รายการ · วันที่ · เวลา · จำนวน · หมวด · ความสำคัญ/วิธีจ่าย/ความหนัก · หมายเหตุ · สถานะ (แอปเขียน ✅/❌)
- ประเภทที่รองรับ: งาน, รายจ่าย, โน้ต, ไอเดีย, ออกกำลังกาย, ซื้อของ
- id ของรายการที่นำเข้าคำนวณจากแถว (`inbox-…`) สองเครื่องนำเข้าแถวเดียวกันจะได้รายการเดียว
- id ของชีตเก็บในไฟล์ซิงค์ เครื่องอื่นจึงรู้จักชีตเดียวกันเอง

## เฟส 2

- **งานประจำ** (`services/recurrences.ts`, `lib/recurrence.ts`): ทุกวัน / จันทร์–ศุกร์ / รายสัปดาห์ (เลือกวัน, ทุก N สัปดาห์) / รายเดือน
  ระบบสร้างงานจริงล่วงหน้า 30 วัน (ตอนเปิดแอปและเมื่อข้ามวัน) โดยใช้ `seriesId + seriesDate` กันซ้ำ ·
  ลบทีละครั้งจะถูกบันทึกเป็น exception ไม่สร้างซ้ำ · แก้ทั้งชุดจะสร้างงานในอนาคตที่ยังไม่เริ่มใหม่ ประวัติที่ทำแล้วไม่เปลี่ยน
- **PWA** (`vite-plugin-pwa`, `src/sw.ts`, `src/pwa/pwa.ts`): ติดตั้งได้ ใช้งานออฟไลน์ (precache app shell) มีแบนเนอร์อัปเดตเวอร์ชัน และ shortcut "เพิ่มงาน/เช็กอินสุขภาพ"
- **แจ้งเตือนบนอุปกรณ์** (`features/notifications/deviceReminders.ts`): เตือนก่อนเริ่มงาน, สรุปงานตอนเช้า, เตือนนิสัย, เตือนเช็กอินสุขภาพ
  ตั้งเวลาได้ใน Settings · กันส่งซ้ำด้วยตาราง `reminderLog` (ส่งครั้งเดียวแม้เปิดหลายแท็บ)
  **ข้อจำกัด:** แจ้งเตือนทำงานขณะแอปเปิดอยู่ (รวมถึงย่อหน้าต่าง/แท็บอื่น) — การแจ้งเตือนตอนปิดแอปสนิทต้องใช้ push server
- **ฐานข้อมูล v2**: เพิ่มตาราง `recurrences`, `reminderLog` และฟิลด์ `seriesId/seriesDate` ใน tasks (มี migration + test)

> PWA/service worker ทำงานเฉพาะ production build (`npm run build && npm run preview` หรือหลัง deploy) ต้องเปิดผ่าน HTTPS หรือ localhost

## ปุ่มลัด

`Ctrl/⌘ K` หรือ `/` ค้นหา · `N` เพิ่มงาน · `Ctrl/⌘ Enter` บันทึกโน้ต · `Esc` ปิดหน้าต่าง
