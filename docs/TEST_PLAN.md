# Test Plan — MyHandwriting

## 1. Testing Strategy

ใช้ Unit tests สำหรับ domain logic, Integration tests สำหรับ IndexedDB/Sync, Component tests สำหรับ interaction และ E2E tests สำหรับ critical user flows

## 2. Unit Tests

### Capture/Geometry
- normalize coordinate สำหรับ canvas หลาย aspect ratios
- raw points ไม่ถูกเปลี่ยนเมื่อ generate smoothed path
- pressure missing ต้องเป็น unsupported ไม่ใช่ค่าที่แต่งขึ้น
- pointercancel ไม่บันทึก stroke ที่ไม่สมบูรณ์โดยไม่ได้ตั้งใจ
- undo/redo คืน stroke state ตามลำดับ

### Unicode/Text
- grapheme segmentation ภาษาไทยไม่แยก combining marks ออกจาก cluster
- normalize lookup text โดยยังรักษา original input
- UTF-16 surrogate pairs/emoji fallback ไม่ทำให้ loop พัง
- Thai corpus ครอบคลุมสระหน้า/บน/ล่าง/หลังและวรรณยุกต์

### Randomizer
- same seed + same dataset revision + same config => same manifest/output
- different seed สร้าง variation ได้เมื่อมีหลาย samples
- sample เดียวต้องไม่ทำให้ loop หรือ throw
- inactive/deleted sample ไม่ถูกเลือก
- weighting มีผลตามคาด
- adjacent duplicate avoidance ไม่ทำให้ไม่มี candidate

### Coverage Analyzer
- นับ active samples ถูกต้อง
- แยก glyph coverage กับ composition coverage
- อักขระที่ไม่มี sample แสดง missing ไม่แสดงว่า complete

## 3. Integration Tests

- save sample: metadata และ stroke payload commit พร้อมกัน
- browser reload: sample ยังคงอยู่
- delete sample: library และ coverage update
- backup export/import: IDs และ stroke counts ตรงกัน
- outbox retry: operation เดิมไม่สร้าง record ซ้ำ
- conflict: local/remote revision ทั้งคู่ยัง recover ได้

## 4. Thai Visual Test Corpus

อย่างน้อยต้องทดสอบ:

- กา, เก, แก, โก, ใจ, ไฟ
- กิ, กี, กึ, กื, กุ, กู
- ก่า, ก้า, ก๊า, ก๋า
- น้ำ, เก่ง, เสื้อ, ผู้ใหญ่, สวัสดี, กรุงเทพฯ
- ๆ, ฯ, ์, ํ และเครื่องหมายวรรคตอน

จัดเก็บ expected output snapshots และตรวจด้วยภาพที่ขนาด/zoom เดียวกัน พร้อม manual review โดยผู้ใช้ภาษาไทย

## 5. E2E Critical Flows

1. เปิดแอปครั้งแรก -> Dashboard empty state -> Collect
2. เขียนตัวอักษร -> Save -> เปิด Glyph Library -> เห็น sample
3. Refresh/offline -> sample ยังอยู่
4. เขียน variant เพิ่ม -> Library แสดงจำนวน variants เพิ่ม
5. Studio ใส่ข้อความ -> Generate -> Regenerate -> export PNG/SVG/PDF
6. ตั้ง seed เดิม -> output manifest ตรงกัน
7. เปิด Cloud Sync -> sync -> ใช้อุปกรณ์/Browser อีกตัว restore
8. เกิด network failure -> outbox pending -> reconnect -> sync success
9. Cloud conflict -> user sees conflict resolution, no silent overwrite
10. Import backup ที่มี malformed file -> import ปฏิเสธอย่างปลอดภัยและข้อมูลเดิมไม่เสีย

## 6. Browser/Device Matrix

- Chrome/Edge Desktop
- Chrome Android
- Safari iPadOS/iOS
- Firefox Desktop (รองรับตามความสามารถของ pointer/IndexedDB)

Pressure sensitivity ต้องทดสอบบน stylus devices อย่างน้อยหนึ่งรุ่น แต่แอปต้องผ่าน core flow แม้ไม่มี pressure

## 7. Release Checklist

- [ ] TypeScript typecheck ผ่าน
- [ ] Lint ผ่าน
- [ ] Unit/integration/E2E tests ที่เกี่ยวข้องผ่าน
- [ ] ไม่มี console errors ใน critical flows
- [ ] ไม่สูญเสียข้อมูลเมื่อ reload/offline
- [ ] Thai corpus visual review ผ่าน
- [ ] Local backup export/import ผ่าน
- [ ] RLS/Storage ownership checks ผ่านก่อนเปิด Cloud Sync
- [ ] ไม่มี secret/service-role key ใน client bundle
- [ ] TTF/OTF ยังปิดหรือเป็น Experimental หากยังไม่ผ่าน interoperability tests
