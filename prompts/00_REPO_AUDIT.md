# Prompt 00 — ตรวจสอบโปรเจกต์ก่อนเริ่ม

คุณเป็น Senior Full-stack Engineer ที่จะรับช่วงพัฒนา MyHandwriting ให้เริ่มจากการตรวจสอบ repository ปัจจุบันก่อน ห้ามแก้ไขไฟล์หรือสร้างโค้ดในขั้นตอนนี้

อ่านเอกสารอ้างอิงใน `docs/` ให้ครบ โดยเฉพาะ PRODUCT_SPEC, UX_UI_SPEC, TECHNICAL_ARCHITECTURE, DATA_MODEL และ DECISIONS_AND_RISKS จากนั้นตรวจสอบ:

1. โครงสร้างไฟล์และ framework ที่ใช้อยู่
2. package manager และ scripts ที่มี
3. dependency และ version ปัจจุบัน
4. routing, styling, component conventions
5. persistence/backend ที่มีอยู่แล้ว
6. tests, lint, typecheck และ build ที่รันได้
7. environment variables ที่ต้องใช้ (ห้ามแสดงค่า secret)
8. จุดที่มีโค้ดเดิมซึ่งต้องรักษาไว้

ส่งรายงานเป็น:
- Current state
- Existing architecture
- Reusable code
- Gaps vs specifications
- Risks/conflicts
- Recommended implementation sequence
- Exact files likely to be created/modified
- Commands to verify current baseline

กฎ: ห้ามเดา ถ้าไม่พบให้ระบุว่าไม่พบ; ห้ามเพิ่ม dependency; ห้ามลบหรือย้ายไฟล์; ห้ามเริ่ม implement จนกว่าจะได้รับคำสั่ง Prompt 01
