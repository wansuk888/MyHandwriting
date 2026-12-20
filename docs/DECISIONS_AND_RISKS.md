# Architecture Decisions and Risks — MyHandwriting

## 1. Key Decisions

### ADR-001: Local-first

**Decision:** IndexedDB เป็นแหล่งข้อมูลหลักในอุปกรณ์; Cloud Sync เป็น optional.  
**Reason:** การเขียนและ Preview ต้องทำงาน Offline และข้อมูลลายมือเป็นข้อมูลส่วนตัว  
**Trade-off:** ต้องออกแบบ outbox, migration, backup และ conflict resolution ให้ดี

### ADR-002: Store vector strokes as source of truth

**Decision:** เก็บ raw vector strokes พร้อม metadata ไม่เก็บเฉพาะ bitmap.  
**Reason:** ปรับขนาด/transform/สร้าง glyph outline และตรวจข้อมูลย้อนหลังได้  
**Trade-off:** ต้องมี geometry processing และการแปลง stroke เป็น outline สำหรับ font generation

### ADR-003: Separate web renderer from font exporter

**Decision:** Renderer สร้างภาพ/เอกสารจาก dataset โดยตรง; Font Exporter เป็น subsystem แยก  
**Reason:** การสุ่มแบบ per-occurrence ทำได้ง่ายกว่าใน renderer; TTF/OTF ต้องมี glyph tables และ shaping features  
**Trade-off:** ผลในฟอนต์มาตรฐานอาจไม่เหมือนผลบนเว็บทุกกรณี

### ADR-004: Use shaping engine for Thai

**Decision:** ใช้ shaping engine เช่น HarfBuzz WASM ร่วมกับ test corpus; ไม่วางสระ/วรรณยุกต์ด้วย random offsets อย่างเดียว  
**Reason:** ภาษาไทยมีการจัดวางเครื่องหมายและการ shaping ที่ซับซ้อน  
**Trade-off:** ต้องออกแบบ mapping จาก shaped glyphs ไปยัง handwriting samples/anchors และจัดการ licenses ของ reference fonts

### ADR-005: Defer font export until proven

**Decision:** MVP ทำ PNG/SVG/PDF ก่อน; TTF/OTF ต้องผ่าน technical spike และ interoperability test  
**Reason:** การสร้าง font tables, outlines, metrics, GSUB/GPOS และ mark positioning ไม่ใช่แค่บันทึกภาพ glyph เป็นฟอนต์  
**Trade-off:** ผู้ใช้จะยังไม่ได้ไฟล์ฟอนต์ใน MVP แม้เป็นเป้าหมายผลิตภัณฑ์ระยะยาว

## 2. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Thai mark placement incorrect | สูง | shaping engine, anchors, Thai corpus, visual tests |
| Samples vary in capture scale/baseline | สูง | normalized coordinate system, calibration, metrics editor |
| Canvas pressure unavailable | กลาง | optional pressure, fallback width, device capability flag |
| Offline data loss | สูง | transaction, backups, crash/reload tests |
| Sync duplicates/conflicts | สูง | idempotency keys, revisioning, tombstones, conflict UI |
| IndexedDB quota/storage eviction | สูง | storage estimate, backup reminders, export tools |
| Font export lacks alternate support | สูง | independent font spike, compatibility matrix, experimental flag |
| Large sample library slows UI | กลาง | pagination/virtualization, lazy payload loading |
| Private strokes accidentally uploaded | สูง | opt-in sync, explicit consent, local-first, privacy tests |
| Dependency license/runtime mismatch | กลาง | dependency/license review before adoption |

## 3. Technical Spikes Required

1. **Thai shaping spike:** shape Thai corpus using selected HarfBuzz WASM wrapper and inspect cluster/glyph/offset output
2. **Sample mapping spike:** replace shaped glyphs with sample geometry while preserving correct marks and advances
3. **Stroke outline spike:** convert centerline/variable-width strokes into valid closed font contours
4. **OpenType spike:** create TTF with cmap, GPOS mark anchors, GSUB alternate selection and test in multiple applications
5. **Local font build spike:** validate whether export can run entirely client-side/WASM or requires a local/remote build service

## 4. Explicit Unknowns

- รุ่น/ชนิด stylus ที่ผู้ใช้จะใช้และ pressure support
- ต้องการใช้ฟอนต์ TTF/OTF ในโปรแกรมใดบ้าง ซึ่งมีผลต่อ OpenType feature support
- จำนวนตัวอย่างเฉลี่ยต่อ glyph และขนาด Dataset จริง
- ต้องการ Sync ไปกี่อุปกรณ์และจะเปิดใช้ Cloud account หรือไม่

ไม่ต้องหยุดการพัฒนา MVP เพื่อรอคำตอบทั้งหมด แต่ต้องเก็บเป็น product decisions ก่อนเปิด Advanced Font Export และ Cloud production
