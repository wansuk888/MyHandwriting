# UX/UI Specification — MyHandwriting

## 1. Design Direction

แนวทางภาพรวม: **quiet creative workspace** ดูสะอาด เป็นเครื่องมือทำงานด้านตัวอักษร ไม่ใช่แอปจดโน้ตที่มีองค์ประกอบตกแต่งมากเกินไป

- พื้นหลังโทน neutral เช่น warm white หรือ charcoal ใน Dark Mode
- ใช้ accent color เพียงหนึ่งสีสำหรับ action หลัก
- พื้นที่เขียนและ Preview ต้องเด่นกว่าการ์ดสถิติ
- ใช้ typography ที่อ่านง่าย รองรับไทยและอังกฤษ
- UI ต้องไม่ทำให้ข้อมูลตัวอย่างดูล้นหรือเหมือนฟอนต์สำเร็จรูป

## 2. Navigation

Desktop: Sidebar ซ้าย + Header + Content canvas  
Tablet: Collapsible sidebar หรือ rail  
Mobile: Bottom navigation สำหรับหน้าหลัก และเมนู More สำหรับ Font Manager/Settings

เมนูหลัก:
1. Dashboard
2. Collect
3. Glyph Library
4. Studio
5. Font Manager
6. Settings

Header ควรแสดงชื่อโปรเจกต์/หน้า, สถานะ Local/Cloud, สถานะ Sync และเมนูบัญชีเมื่อเปิด Cloud

## 3. Design Tokens

| Token | ค่าแนะนำ |
|---|---|
| Font UI | Noto Sans Thai หรือ system sans ที่มี fallback ไทย |
| Radius | 8–14 px; ใช้สม่ำเสมอ |
| Spacing | scale 4/8/12/16/24/32 px |
| Content max width | 1440 px |
| Sidebar width | 240–264 px |
| Border | neutral 1 px |
| Shadow | ต่ำ ใช้เฉพาะ floating surface |
| Light background | #F7F7F5 หรือ neutral ใกล้เคียง |
| Dark background | #151618 หรือ neutral ใกล้เคียง |
| Accent | เลือกสีหลักหนึ่งสีและคงที่ทั้งระบบ |

สีต้องถูกเก็บเป็น CSS variables และมี semantic tokens เช่น `--bg`, `--surface`, `--text`, `--muted`, `--border`, `--accent`, `--danger`, `--success` ห้าม hardcode สีใน component จำนวนมาก

## 4. Screen Specifications

### 4.1 Dashboard

วัตถุประสงค์: สรุปสถานะ Dataset และพาผู้ใช้เข้าสู่งานถัดไป

ส่วนประกอบ:
- Welcome/project title
- Summary cards: total samples, distinct glyphs, coverage, pending sync
- Coverage by language/category
- Recent collection sessions
- Continue collecting: แนะนำกลุ่มอักขระที่ยังขาด
- Backup status

Empty state: ถ้ายังไม่มีข้อมูล ให้แสดงคำอธิบายสั้นและปุ่มเริ่ม Collect ไม่แสดงกราฟศูนย์ที่ไม่มีประโยชน์

### 4.2 Collect

Layout Desktop:
- แถบซ้าย: prompt/target character, progress, category
- กลาง: canvas กว้างและสูงเพียงพอ
- ด้านขวาหรือ toolbar: pen size, color, undo, redo, clear, save

Mobile:
- prompt อยู่ด้านบน
- canvas กินพื้นที่ส่วนใหญ่ของหน้าจอ
- toolbar เป็นแถวล่างหรือ bottom sheet
- ป้องกัน browser scrolling ขณะลากปากกาเฉพาะบริเวณ canvas ด้วย `touch-action: none`

States:
- Ready: แสดงตัวอักษร/คำเป้าหมาย
- Drawing: แสดง stroke สด
- Unsaved: เตือนเมื่อกำลังออกจากหน้าที่มีงานยังไม่บันทึก
- Saved: แสดง confirmation และ sample ID แบบไม่รบกวน
- Error: บอกสาเหตุและให้ retry โดยไม่ล้าง canvas

### 4.3 Glyph Library

- Filter: language, category, coverage, active/inactive
- Search: Unicode character, label หรือ code point
- Grid: tile ของตัวอักษรพร้อมจำนวน samples และสถานะ
- Detail panel: preview sample, metadata, anchors, baseline, weight, active state
- Compare mode: ดู variants ของ glyph เดียวกันในขนาดเดียวกัน
- Bulk import/export metadata เฉพาะเมื่อมีความจำเป็น

ห้ามใช้ตัวอย่าง placeholder ที่ทำให้เข้าใจว่าเป็นข้อมูลจริง ให้แสดง empty tile หรือคำว่า No sample

### 4.4 Handwriting Studio

Layout Desktop:
- ซ้าย: text input และ controls
- กลาง: paper preview
- ขวา: output/settings panel หรือใช้ responsive panel

Controls:
- Text area
- Mode: Natural / Realistic / Clean / Random / Consistent
- Variation amount
- Font size
- Line height
- Letter spacing
- Paper size: Auto, A4, Letter, Custom
- Margins
- Seed: Auto / fixed
- Regenerate
- Export PNG / SVG / PDF

Mobile: ใช้ tabs หรือ collapsible panels เพื่อไม่บีบ Preview; ปุ่ม Generate/Export เข้าถึงง่าย

Preview state ควรแสดง missing glyph/fallback อย่างชัดเจน และต้องรักษาข้อความแม้ผู้ใช้เปลี่ยน mode หรือ refresh

### 4.5 Font Manager

- Font projects list
- Dataset coverage summary
- Language coverage
- Build status: Not ready / Experimental / Ready / Failed
- Preview panel
- Export history
- Compatibility note สำหรับ OpenType features

ปิดปุ่ม TTF/OTF หรือแสดง Experimental จนกว่าระบบผ่าน release gate

### 4.6 Settings

Sections:
- Appearance: Light/Dark/System
- Language: ไทย/English
- Storage: local usage, dataset backup/export
- Cloud: Connect account, enable sync, last sync, pending changes
- Privacy: local delete, cloud delete, download data
- About: app version, schema version, licenses/credits

## 5. Interaction Rules

- Save เป็น primary action ใน Collect
- หลีกเลี่ยง destructive actions ที่ไม่มี confirmation
- Clear canvas ต้องมี Undo หรือ confirmation
- Autosave draft ทำได้ แต่ต้องแยกจาก “sample ที่บันทึกแล้ว”
- ทุกปุ่มต้องมี loading/disabled state เมื่อกำลังทำงาน
- Error message ต้องบอกวิธีแก้หรือ retry ได้
- Sync status ต้องไม่ใช้สีอย่างเดียว ต้องมีข้อความกำกับ
- Preview regeneration ต้องไม่แก้ source strokes

## 6. Responsive Breakpoints

| Name | Width | Behaviour |
|---|---:|---|
| Mobile | < 640 px | bottom nav, stacked panels |
| Tablet | 640–1023 px | compact sidebar/rail, two-column where possible |
| Desktop | >= 1024 px | full sidebar, multi-panel workspace |
| Wide | >= 1440 px | จำกัด max-width และเพิ่มพื้นที่ Preview |

## 7. Accessibility

- keyboard focus ชัดเจน
- controls มี accessible name
- ใช้ semantic buttons/forms
- contrast ผ่าน WCAG AA สำหรับข้อความปกติเท่าที่ทำได้
- canvas มีคำอธิบายและ controls ที่ใช้งานด้วย keyboard ได้สำหรับ action ที่ไม่ใช่การวาด
- status messages ใช้ aria-live อย่างเหมาะสม

## 8. Component Inventory

`AppShell`, `Sidebar`, `Topbar`, `SyncStatus`, `StatCard`, `CoverageBar`, `WritingCanvas`, `CanvasToolbar`, `PromptCard`, `GlyphGrid`, `GlyphTile`, `SampleCard`, `VariantCompare`, `TextEditor`, `PaperPreview`, `RenderControls`, `ExportDialog`, `EmptyState`, `ErrorState`, `ConfirmDialog`, `Toast`, `SettingsSection`

ควรสร้าง component ตามหน้าที่ ไม่สร้าง component abstraction ซับซ้อนเกินจำเป็นในช่วงแรก
