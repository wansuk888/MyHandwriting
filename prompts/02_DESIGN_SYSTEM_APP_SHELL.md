# Prompt 02 — Design System และ App Shell

สร้าง UI foundation และ navigation ของ MyHandwriting ตาม `docs/UX_UI_SPEC.md`

ขอบเขต:
- AppShell, Sidebar/Bottom navigation, Topbar
- Light/Dark/System theme ผ่าน design tokens
- Responsive breakpoints สำหรับ mobile/tablet/desktop
- Shared components: Button, Input, Card, Badge/Status, Dialog, Toast, EmptyState, LoadingState, ErrorState
- สร้างหน้า placeholder ทั้ง 6 หน้า โดยไม่สร้าง feature logic ปลอม
- Dashboard empty state ที่ชวนเริ่ม Collect

แนวทางภาพ:
- quiet creative workspace, minimal, professional
- พื้นที่ทำงานและ canvas สำคัญกว่าการ์ดตกแต่ง
- ใช้ semantic CSS variables ไม่ hardcode สีทุก component
- รองรับภาษาไทยและอังกฤษด้วย font fallback ที่เหมาะสม
- ไม่ใช้ emoji เป็นไอคอน UI; ใช้ icon library ที่มีอยู่หรือเพิ่มอย่างมีเหตุผล

ข้อกำหนดคุณภาพ:
- ทุก navigation ทำงานจริง
- active route แสดงชัด
- keyboard focus และ accessible labels
- ไม่มีปุ่มที่ดูคลิกได้แต่ไม่ทำงาน; placeholder ให้ระบุ disabled/coming later
- ตรวจ responsive ที่ 360px, 768px และ 1440px

ก่อนจบให้แนบภาพหน้าจอหรือระบุวิธีตรวจ UI พร้อมรัน lint/typecheck/test/build
