# Product Specification — MyHandwriting

**เอกสาร:** Product Requirements Document (PRD)  
**สถานะ:** Baseline สำหรับเริ่มพัฒนา  
**แพลตฟอร์ม:** Responsive Web / PWA  
**ภาษา:** ไทย อังกฤษ ตัวเลข และสัญลักษณ์  

## 1. Product Vision

MyHandwriting เป็นเว็บแอปส่วนตัวสำหรับเก็บตัวอย่างลายมือจากการเขียนผ่านหน้าจอ แล้วนำข้อมูลลายเส้นเหล่านั้นมาสร้างข้อความใหม่ที่มีความหลากหลายใกล้เคียงการเขียนจริงของเจ้าของข้อมูล โดยรองรับการจัดเก็บในเครื่อง การสำรองขึ้น Cloud การส่งออกภาพ/เอกสาร และการสร้างไฟล์ฟอนต์ในระยะถัดไป

แกนหลักของผลิตภัณฑ์คือ **Handwriting Dataset + Rendering Engine** ไม่ใช่เพียงตัวแปลงข้อความเป็นฟอนต์ทั่วไป

## 2. Goals

1. ให้ผู้ใช้เขียนตัวอักษรและข้อความผ่านหน้าจอสัมผัสหรือเมาส์ได้
2. บันทึกแต่ละตัวอย่างเป็น vector strokes พร้อม metadata ที่จำเป็น
3. จัดหมวดหมู่ตัวอย่างตาม Unicode character, grapheme และบริบทของคำ
4. แสดงคลังตัวอย่าง เปรียบเทียบ แก้ไข metadata และลบตัวอย่างได้
5. สร้างข้อความด้วยการเลือก glyph variant หลายรูปแบบ และกำหนด seed เพื่อสร้างผลเดิมซ้ำได้
6. รองรับการจัดวางภาษาไทยอย่างถูกต้อง ไม่สุ่มตำแหน่งสระ/วรรณยุกต์แบบอิสระ
7. ทำงานหลักแบบ Offline-first และ Sync/Backup ขึ้น Cloud เมื่อผู้ใช้เปิดใช้
8. ส่งออก PNG, SVG และ PDF ในรุ่นแรก
9. วางโครงสร้างรองรับ TTF/OTF โดยไม่ทำให้ความสามารถหลักต้องพึ่งบริการ Cloud

## 3. Non-goals ของ MVP

- ไม่ใช้ AI/ML สร้างลายมือจากศูนย์
- ไม่รองรับการฝึกโมเดล Generative AI
- ไม่ทำ OCR จากภาพกระดาษในรุ่นแรก (สเปกปัจจุบันเลือกการเขียนผ่านหน้าจอ)
- ไม่ทำระบบหลายผู้ใช้ร่วมแก้ไข Dataset เดียวกันแบบเรียลไทม์
- ไม่รับประกันว่า TTF/OTF จะสุ่ม glyph ได้เหมือน Renderer บนเว็บในทุกโปรแกรม
- ไม่บังคับให้ผู้ใช้สมัครบัญชีก่อนใช้ Local features

## 4. User Profile และการใช้งาน

ผู้ใช้หลักคือเจ้าของลายมือที่ต้องการสร้างคลังตัวอย่างของตนเอง ใช้ผ่านมือถือ แท็บเล็ต หรือคอมพิวเตอร์ อุปกรณ์ที่มี stylus และ pressure sensitivity จะให้ข้อมูลเพิ่ม แต่ระบบต้องใช้งานได้แม้อุปกรณ์ไม่รองรับแรงกด

## 5. Functional Requirements

### 5.1 Application Shell

- FR-001: เว็บต้องมี Dashboard, Collect, Glyph Library, Handwriting Studio, Font Manager และ Settings
- FR-002: Layout ต้องรองรับมือถือ แท็บเล็ต และ Desktop
- FR-003: แสดงสถานะ Offline/Online และสถานะ Sync อย่างชัดเจน
- FR-004: การใช้งาน Local ต้องไม่ถูกบล็อกด้วยการไม่มีบัญชีหรืออินเทอร์เน็ต

### 5.2 Digital Collection

- FR-010: ผู้ใช้เขียนด้วย Pointer Events ได้ทั้ง pen, touch และ mouse
- FR-011: ระบบเก็บจุด X/Y, เวลา, pressure (เมื่อมี), pointer type และลำดับ stroke
- FR-012: ระบบรองรับ Undo, Redo, Clear, Save และการยกเลิกโดยไม่บันทึก
- FR-013: ระบบ Normalize พิกัดจากพื้นที่วาดเป็น coordinate space มาตรฐาน โดยเก็บขนาด canvas ต้นฉบับไว้ใน metadata
- FR-014: ข้อมูลดิบต้องไม่ถูกทำ smoothing หรือ transform ทับโดยถาวร ให้เก็บ raw strokes แยกจาก processed preview
- FR-015: ผู้ใช้สามารถใส่ label/ข้อความต้นแบบและตรวจสอบตัวอย่างก่อนบันทึก
- FR-016: หากไม่มี pressure ให้ใช้ค่ากลางที่กำหนดและบันทึก `pressureSupported=false` ห้ามแกล้งสร้างข้อมูลแรงกด

### 5.3 Glyph Library

- FR-020: แสดงตัวอักษรตามชุดภาษา/หมวดหมู่และสถานะ coverage
- FR-021: ผู้ใช้เปิดดู variant ของ glyph เดียวกันได้
- FR-022: ผู้ใช้แก้ไข label, category, baseline, advance width และ anchor metadata ได้
- FR-023: ผู้ใช้ตั้งสถานะ active/inactive และน้ำหนักการสุ่มของ sample ได้
- FR-024: ลบ sample ได้ พร้อมยืนยัน และมีทางกู้คืนจาก Trash/soft delete ในระยะเวลาที่กำหนด
- FR-025: จัดเก็บทั้ง single-character samples และ grapheme/word-context samples

### 5.4 Thai Text Support

- FR-030: ใช้ Unicode เป็นมาตรฐานข้อมูลข้อความ
- FR-031: ระบบต้องไม่แบ่งอักขระไทยโดยใช้ `string.split('')` หรือวน UTF-16 code unit แบบไม่ระวัง
- FR-032: ใช้ grapheme segmentation และ shaping engine ที่ผ่านการทดสอบกับภาษาไทย
- FR-033: จัดตำแหน่งสระและวรรณยุกต์จากผล shaping/anchor metadata ไม่ใช้การสุ่มตำแหน่งแบบอิสระ
- FR-034: มีชุดข้อความทดสอบภาษาไทย ครอบคลุมสระหน้า/บน/ล่าง/หลัง วรรณยุกต์ และเครื่องหมายซ้อน
- FR-035: ถ้าขาด sample สำหรับอักขระใด ต้องใช้ fallback ที่ชัดเจนและแจ้งผู้ใช้ ไม่ทำให้ render หยุดทั้งข้อความ

### 5.5 Randomized Renderer

- FR-040: เลือก sample variant ตาม pool ของ glyph หรือ grapheme ที่มี
- FR-041: มี random seed เพื่อสร้างผลลัพธ์เดิมซ้ำได้
- FR-042: รองรับโหมด Natural, Realistic, Clean, Random และ Consistent
- FR-043: ใช้ geometric variation แบบมีขอบเขต เช่น scale, rotation, baseline adjustment และ spacing
- FR-044: ป้องกัน variant ซ้ำติดกันเมื่อมีตัวเลือกเพียงพอ โดยไม่ทำให้ระบบสุ่มไม่มีทางเลือก
- FR-045: สามารถตั้งค่า per-document และ per-run ได้
- FR-046: การสุ่มต้องไม่เปลี่ยน topology/โครงสร้างอักขระจนอ่านผิดหรือทำให้เครื่องหมายไทยหลุดตำแหน่ง

### 5.6 Handwriting Studio และ Export

- FR-050: พิมพ์หรือวางข้อความเพื่อ Preview ได้
- FR-051: ปรับขนาดตัวอักษร ระยะบรรทัด ระยะตัวอักษร ขนาดกระดาษ ขอบ และโหมดสุ่มได้
- FR-052: กด Regenerate เพื่อสุ่มใหม่ โดยรักษาข้อความและการตั้งค่าอื่นไว้
- FR-053: Export PNG, SVG และ PDF ได้
- FR-054: Export ต้องทำในเครื่องสำหรับ MVP หาก library รองรับ และไม่ส่งตัวอย่างลายมือไป Cloud โดยไม่จำเป็น
- FR-055: แสดงคำเตือนอักขระที่ไม่มี sample หรือมีเพียง fallback

### 5.7 Font Manager

- FR-060: แสดงรายการ Font Project และสถานะความพร้อมของ glyph coverage
- FR-061: แยก Font Preview/Font Export ออกจาก Web Renderer
- FR-062: TTF/OTF เป็น Advanced feature ที่เปิดใช้หลังผ่าน technical spike
- FR-063: Font Export ต้องรายงานข้อจำกัดเรื่อง OpenType alternate/shaping compatibility
- FR-064: ห้ามแสดงปุ่ม Export TTF/OTF เป็นพร้อมใช้งานจนกว่าการทดสอบไฟล์จริงผ่าน

### 5.8 Local-first และ Cloud Sync

- FR-070: เก็บข้อมูลหลักใน IndexedDB ผ่าน Dexie.js
- FR-071: บันทึกการเขียนต้องสำเร็จใน Local ก่อนแจ้งว่า Save สำเร็จ
- FR-072: มี outbox สำหรับรายการรอ Sync และ retry แบบ exponential backoff
- FR-073: Sync ต้อง idempotent และใช้ stable IDs/operation IDs ป้องกันข้อมูลซ้ำ
- FR-074: รองรับสถานะ Pending, Synced, Failed และ Conflict
- FR-075: Cloud Sync เป็น optional และต้องเปิดใช้โดยผู้ใช้
- FR-076: หากพบ conflict ห้ามเขียนทับ sample เดิมโดยไม่เก็บเวอร์ชันหรือแจ้งผู้ใช้
- FR-077: มี Export/Import backup package เพื่อย้ายข้อมูลโดยไม่ต้องพึ่ง Cloud

## 6. Non-functional Requirements

- NFR-001 Performance: การเขียนต้องไม่สะดุดจากการบันทึกฐานข้อมูลทุกจุด; buffer points ในหน่วยความจำและ persist เป็นช่วง/เมื่อจบ stroke
- NFR-002 Reliability: ปิดแท็บหรือรีเฟรชหลัง Save แล้วข้อมูลที่ยืนยันว่าบันทึกสำเร็จต้องไม่สูญหาย
- NFR-003 Offline: Collect, Library, Studio และ Local Export ที่รองรับ ต้องใช้งานได้ Offline หลังโหลดแอปแล้ว
- NFR-004 Privacy: Dataset เป็นข้อมูลส่วนตัว; Sync ต้อง opt-in; มีปุ่มลบ Cloud data และลบ Local data แยกกัน
- NFR-005 Security: ใช้ Supabase RLS และตรวจ ownership ทุก object; ห้ามใส่ service-role key ใน client
- NFR-006 Accessibility: ปุ่มมี label, keyboard navigation ใช้ได้, contrast เหมาะสม และไม่พึ่งสีอย่างเดียวในการสื่อสถานะ
- NFR-007 Compatibility: ทดสอบ Chromium-based desktop/mobile และ Safari iPad/iOS; feature pressure เป็น optional
- NFR-008 Portability: ผู้ใช้ export Dataset ต้นฉบับเป็น JSON/ZIP ได้
- NFR-009 Maintainability: แยก modules และมี unit tests สำหรับ segmentation, randomizer, geometry และ sync

## 7. MVP Scope และ Release Gates

### MVP A — Local Collection

Dashboard shell, Collect canvas, vector stroke persistence, Glyph Library, local backup/import, basic coverage analyzer

**Gate:** เขียน บันทึก ปิด/เปิดเว็บ และโหลด sample เดิมได้จริงบนอย่างน้อย 2 browser families

### MVP B — Thai-aware Rendering

Text input, shaping integration/prototype, glyph replacement, randomization seed, Preview, PNG/SVG/PDF export

**Gate:** ชุดทดสอบภาษาไทยแสดงผลถูกต้อง ไม่มีสระ/วรรณยุกต์ลอยหรือสลับตำแหน่งใน test corpus ที่ตกลงไว้

### MVP C — Cloud Sync

Supabase Auth (optional), metadata tables, Storage objects, outbox sync, conflict handling, restore

**Gate:** ทดสอบ offline edits, reconnect, duplicate retry และ cross-device restore ได้

### MVP D — Font Export

Technical spike สำหรับ glyph outlines, metrics, cmap, GSUB/GPOS และ alternates; ส่งออก TTF/OTF เป็น experimental จนกว่าจะผ่าน interoperability tests

## 8. Acceptance Criteria หลัก

1. ผู้ใช้เขียน glyph บน canvas แล้วบันทึกเป็น vector sample ได้
2. sample มี stable ID และเปิดดู/โหลดกลับได้
3. variant หลายตัวของอักขระเดียวกันอยู่ร่วมกันโดยไม่เขียนทับ
4. Renderer ใช้ sample ที่มีอยู่จริง ไม่สร้างข้อมูลลายมือปลอมมาแทน
5. ข้อความไทยจาก test corpus ผ่านการจัดวางตาม expected rendering ที่ตรวจด้วยภาพ
6. การ Generate ด้วย seed เดิมและ dataset version เดิมให้ผลเดิม
7. การใช้งานหลักไม่ต้องมี Network
8. Cloud Sync ไม่ทำให้เกิด duplicate record เมื่อ retry
9. Backup export/import รักษา strokes, metadata และ sample IDs
10. TTF/OTF แสดงสถานะ experimental/disabled จนกว่าจะผ่านเกณฑ์จริง

## 9. Product Analytics ภายในเครื่อง

เก็บเฉพาะสถิติที่ช่วยผู้ใช้จัดการคลัง เช่น จำนวน sample, coverage ต่อชุดอักขระ, sample ที่ยังไม่ผ่าน quality review และวันที่สำรองล่าสุด ไม่ส่ง telemetry หรือเนื้อหาลายมือออกนอกเครื่องโดยปริยาย
