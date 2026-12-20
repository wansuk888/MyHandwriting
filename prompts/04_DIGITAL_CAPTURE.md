# Prompt 04 — Digital Handwriting Capture

พัฒนาหน้า Collect และระบบบันทึกลายมือดิจิทัลตาม FR-010 ถึง FR-016

UI:
- target prompt/character
- large writing canvas
- pen width/color controls
- Undo, Redo, Clear, Save
- แสดงสถานะ Draft/Saved และจำนวน strokes
- รองรับ responsive touch layout

Engineering:
- ใช้ Pointer Events เพื่อรองรับ pen/touch/mouse
- จัดการ pointer capture และ pointercancel ให้ถูกต้อง
- ใช้ `touch-action: none` เฉพาะ canvas area
- เก็บ normalized X/Y, relative timestamp, pressure เมื่อ browser ส่งจริง, pointerType และ stroke order
- เก็บ canvas dimensions และ `pressureSupported`
- buffer input ใน memory; อย่าเขียน IndexedDB ทุก pointermove
- raw points ต้องไม่ถูก smoothing ทับ; smoothing เป็น derived representation
- handle resize โดยไม่ทำให้ coordinate system เพี้ยน
- Save ต้องบันทึก metadata+payload แบบ transaction และแสดง success หลัง commit เท่านั้น
- มี unsaved changes guard

ทดสอบ:
- mouse/touch/pen paths
- pressure unavailable
- undo/redo
- clear/undo
- pointercancel
- save/reload
- canvas resize

ห้ามเพิ่ม AI/OCR หรือ cloud upload ในขั้นตอนนี้ ห้าม hardcode ว่าอุปกรณ์ทุกชนิดมี pressure
