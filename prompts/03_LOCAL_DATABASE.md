# Prompt 03 — Local Database และ Domain Types

สร้าง data layer แบบ Local-first ตาม `docs/DATA_MODEL.md` และ Architecture

งาน:
1. กำหนด TypeScript domain types สำหรับ GlyphCatalog, GlyphSample, StrokePayload, CompositionSample, CollectionSession, RenderProject, FontProject และ SyncOutbox
2. ติดตั้ง/ตั้งค่า Dexie.js หากยังไม่มี และสร้าง versioned IndexedDB schema
3. สร้าง repository interfaces/implementations แยกจาก React components
4. เพิ่ม migration strategy และ schema version
5. สร้าง CRUD สำหรับ glyph catalog, glyph samples และ stroke payloads
6. บันทึก metadata+payload ใน transaction เดียว
7. เพิ่ม unit/integration tests สำหรับ create/read/update/delete, reload persistence และ migration

กฎข้อมูล:
- IDs เป็น UUID และคงเดิมข้าม Local/Cloud
- raw strokes แยกจาก processed preview
- original text แยกจาก normalized lookup text
- ลบด้วย soft-delete/tombstone ก่อน purge
- ห้ามเก็บ sample payload เต็มใน console logs
- ห้ามสร้าง mock sample ที่แสดงว่าเป็นลายมือผู้ใช้

ยังไม่เชื่อม Supabase ในขั้นตอนนี้

Acceptance: สร้าง sample พร้อม strokes, reload browser context แล้วอ่านกลับได้; metadata และ payload ต้องไม่ orphan เมื่อ transaction fail

รัน typecheck/lint/tests และรายงาน schema ที่สร้างพร้อมเหตุผลของ index
