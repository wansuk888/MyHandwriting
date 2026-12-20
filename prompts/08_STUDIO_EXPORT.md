# Prompt 08 — Handwriting Studio และ Export PNG/SVG/PDF

สร้าง Handwriting Studio ตาม UX spec โดยใช้ Randomized Renderer ที่ผ่าน tests แล้ว

ฟังก์ชัน:
- text input และ paste text
- paper preview
- modes และ variation amount
- font size, line height, letter spacing, margins, paper size
- seed auto/fixed และ Regenerate
- render progress/error state
- Export PNG, SVG, PDF
- แจ้ง missing glyph/fallback ก่อน export
- บันทึก RenderProject และ render manifest ใน Local DB

ข้อกำหนด:
- Preview ต้อง responsive และ zoom ไม่ทำให้ตำแหน่ง glyph เพี้ยน
- export ต้องรักษาความคมชัดและขนาดหน้า
- SVG ต้อง sanitize/หลีกเลี่ยงการ inject markup จาก user input
- PDF ต้องทดสอบภาษาไทยและ mark positions จริง
- ไม่อัปโหลดข้อความหรือ Dataset ขึ้น Cloud
- ถ้า export format/library มีข้อจำกัด ให้ระบุและไม่แสดง success ปลอม

ทดสอบ corpus ไทย/อังกฤษ/ตัวเลข/สัญลักษณ์, long text, empty text, missing glyph, fixed seed และ export dimensions
