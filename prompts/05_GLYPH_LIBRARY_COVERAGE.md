# Prompt 05 — Glyph Library และ Coverage Analyzer

สร้าง Glyph Library ตาม UX spec และ Data Model

คุณสมบัติ:
- filter ตาม script/category/status/coverage
- search ด้วย character, label หรือ code point
- glyph grid แสดงจำนวน sample และสถานะ
- detail view แสดง variants และ sample metadata
- compare variants ในขนาด/scale เดียวกัน
- แก้ไข status, randomWeight, baseline, advanceWidth และ anchor metadata ได้
- เปิด/ปิด sample จาก random pool
- soft delete พร้อม confirmation
- Coverage Analyzer แสดง missing/low/adequate ตาม threshold ที่ตั้งค่าได้
- แยก single glyph coverage และ composition/word coverage

ข้อกำหนด:
- ใช้ข้อมูลจริงจาก IndexedDB เท่านั้น
- empty state ต้องชัดเจน
- ห้ามนับ draft/inactive/deleted เป็น active coverage
- ไม่กำหนดว่าตัวอย่าง 20 ชิ้นเป็นมาตรฐานตายตัว ให้เป็นค่าเริ่มต้นที่ปรับได้
- pagination/virtualization เมื่อข้อมูลมาก

เพิ่ม tests สำหรับการนับ coverage, filtering, soft delete และ random pool eligibility
