# Prompt 01 — Project Foundation

พัฒนา foundation ของ MyHandwriting โดยอิงเอกสาร `docs/` และรายงาน Repo Audit ที่ได้รับอนุมัติแล้ว

เป้าหมาย:
- เตรียมโครงสร้าง Next.js/React/TypeScript ตาม framework ที่ repository ใช้จริง
- ตั้งค่า lint, typecheck, test runner และ environment validation เท่าที่จำเป็น
- สร้าง modular folder structure สำหรับ app, components, modules, lib และ tests โดยปรับให้เข้ากับ repository เดิม
- สร้าง route placeholder สำหรับ Dashboard, Collect, Glyph Library, Studio, Font Manager และ Settings
- เพิ่ม README สั้น ๆ สำหรับ setup และ scripts

ข้อกำหนด:
- ใช้ package manager เดิม ห้ามเปลี่ยนโดยไม่มีเหตุผล
- ตรวจ version ปัจจุบันก่อนเพิ่ม package และใช้ compatible stable version
- ห้ามใส่ Supabase secret/service-role key ใน client
- ยังไม่สร้างระบบ Cloud Sync หรือ Font Generator
- อย่าเพิ่มข้อมูลตัวอย่างที่ดูเหมือนลายมือจริง

ส่งมอบ:
1. รายชื่อไฟล์ที่สร้าง/แก้
2. สรุป architecture ที่ลงมือจริง
3. คำสั่ง run/dev/test/lint/typecheck/build
4. ผลการรันคำสั่งจริง
5. ข้อจำกัดหรือเรื่องที่ต้องตัดสินใจ

ต้องรัน typecheck, lint, tests และ build ตาม scripts ที่มีอยู่ แก้เฉพาะปัญหาที่เกิดจากงานนี้
