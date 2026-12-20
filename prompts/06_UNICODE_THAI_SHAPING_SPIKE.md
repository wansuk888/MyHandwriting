# Prompt 06 — Unicode และ Thai Shaping Technical Spike

ก่อนสร้าง Renderer เต็มรูปแบบ ให้ทำ technical spike สำหรับการแสดงผลข้อความไทยตาม `docs/TECHNICAL_ARCHITECTURE.md` และ `docs/DECISIONS_AND_RISKS.md`

เป้าหมาย:
- ตรวจสอบ `Intl.Segmenter` และ fallback สำหรับ grapheme segmentation
- ประเมิน HarfBuzz WASM wrapper ที่ใช้งานได้ใน browser/bundler ปัจจุบัน
- เลือก reference shaping font ที่มี license เหมาะสมและบันทึก license/attribution
- สร้าง proof-of-concept ที่ shape Thai corpus แล้วรายงาน glyph IDs, clusters, advances และ offsets
- ตรวจว่าผล shaping map กลับไปยัง source text ได้ถูกต้อง
- ทำ sample renderer prototype ที่แทน glyph อย่างน้อย base + top mark + bottom mark โดยรักษาตำแหน่ง shaping

Test corpus:
`กา เก แก โก ใจ ไฟ กิ กี กึ กื กุ กู ก่า ก้า ก๊า ก๋า น้ำ เก่ง เสื้อ ผู้ใหญ่ สวัสดี กรุงเทพฯ`

ข้อกำหนด:
- ห้ามวางสระ/วรรณยุกต์ด้วยการสุ่ม pixel offsets แบบอิสระ
- ห้ามใช้ `split('')` เป็นตัวแบ่งตัวอักษร
- เก็บ original text และ normalized lookup text แยกกัน
- หาก HarfBuzz mapping ยังไม่เสถียร ให้รายงานข้อจำกัดและเสนอทางเลือก ห้ามแสร้งทำว่าเสร็จ
- ห้ามกระทบ Collect/Library ที่ทำงานแล้ว

ส่งผล spike เป็นเอกสารสั้น ๆ: selected library/version/license, architecture, corpus screenshots/results, known gaps, recommendation และ go/no-go สำหรับ Prompt 07
