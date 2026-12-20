# Technical Architecture — MyHandwriting

## 1. Architecture Summary

รูปแบบระบบ: **Local-first modular web application**

- Frontend: Next.js App Router + React + TypeScript
- UI: Tailwind CSS และ component primitives ที่เลือกอย่างมีเหตุผล
- Local persistence: IndexedDB ผ่าน Dexie.js
- Drawing: Pointer Events + Canvas rendering; เก็บเส้นเป็น vector JSON
- PWA: Service Worker สำหรับ app shell และ static assets; ห้าม cache user-private cloud responses แบบไม่ปลอดภัย
- Cloud: Supabase Auth (optional), PostgreSQL metadata, Storage objects, RLS
- Text processing: Unicode-aware segmentation + HarfBuzz WASM shaping integration/prototype
- Rendering: custom vector renderer ที่ใช้ shaping output และ glyph sample assets
- Export: SVG/PNG/PDF ก่อน; TTF/OTF ผ่านแยก Font Build subsystem

ไม่จำเป็นต้องใช้ server API สำหรับการเขียน/Preview/Local export ใน MVP

## 2. High-level Diagram

```mermaid
flowchart TB
  UI[Responsive Web / PWA] --> APP[Application Services]
  APP --> COLLECT[Capture Service]
  APP --> LIB[Glyph Library Service]
  APP --> TEXT[Text Processing Service]
  APP --> RENDER[Randomized Renderer]
  APP --> EXPORT[Export Service]
  COLLECT --> LOCAL[(IndexedDB / Dexie)]
  LIB --> LOCAL
  TEXT --> SHAPER[HarfBuzz WASM + Reference Shaping Font]
  RENDER --> SHAPER
  RENDER --> LOCAL
  EXPORT --> RENDER
  LOCAL <--> SYNC[Sync Engine / Outbox]
  SYNC <--> CLOUD[(Supabase Postgres + Storage)]
  EXPORT --> FONT[Font Build Adapter - later phase]
```

## 3. Layer Responsibilities

### Presentation Layer
รับ input, แสดงสถานะ, จัด layout และไม่ถือ business logic หนัก

### Application Layer
กำหนด use cases เช่น `saveSample`, `listGlyphSamples`, `generatePreview`, `exportDocument`, `syncPendingChanges`

### Domain Layer
โมเดล Glyph, Sample, Stroke, Anchor, RenderConfig, FontProject และกฎ randomization/validation

### Infrastructure Layer
Dexie repositories, Supabase adapters, HarfBuzz binding, file export และ browser APIs

การเรียก IndexedDB/Supabase โดยตรงจาก React component ไม่ควรทำ ให้ผ่าน service/repository interface

## 4. Suggested Project Structure

```text
src/
  app/
    (workspace)/
      dashboard/page.tsx
      collect/page.tsx
      library/page.tsx
      studio/page.tsx
      fonts/page.tsx
      settings/page.tsx
    layout.tsx
    globals.css
  components/
    app-shell/
    collect/
    library/
    studio/
    shared/
  modules/
    capture/
      pointer-input.ts
      stroke-recorder.ts
      stroke-smoothing.ts
    glyphs/
      glyph-types.ts
      glyph-repository.ts
      coverage-analyzer.ts
    text/
      unicode-normalization.ts
      grapheme-segmentation.ts
      shaping-adapter.ts
      thai-test-corpus.ts
    renderer/
      randomizer.ts
      layout-engine.ts
      vector-renderer.ts
    export/
      png-exporter.ts
      svg-exporter.ts
      pdf-exporter.ts
      font-exporter.interface.ts
    sync/
      outbox.ts
      sync-engine.ts
      conflict-resolver.ts
    storage/
      db.ts
      migrations/
      repositories/
    cloud/
      supabase-client.ts
      supabase-adapter.ts
  lib/
  types/
  styles/
  tests/
```

ปรับตามโครงสร้าง repository จริงก่อนสร้างไฟล์ ห้ามบังคับย้ายทุกอย่างถ้าโปรเจกต์เดิมมี convention ที่ดีอยู่แล้ว

## 5. Data Flow — Capture

1. Pointer down: สร้าง stroke ใหม่และบันทึก pointer type/pressure availability
2. Pointer move: เก็บ points ใน memory buffer; ใช้ `requestAnimationFrame` เฉพาะการวาด preview (อย่าบันทึกทุก frame)
3. Pointer up/cancel: finalize stroke และ normalize coordinates
4. Validate: ตรวจว่ามี points เพียงพอและอยู่ใน canvas bounds ตามกฎ
5. Save: persist raw strokes และ metadata ลง IndexedDB ใน transaction เดียว
6. Update UI: แจ้ง Saved หลัง transaction สำเร็จเท่านั้น

ข้อมูลดิบต้องคงเดิม; smoothing/denoise เป็น derived data ที่สร้างใหม่ได้

## 6. Stroke Data Model

- `x`, `y`: normalized coordinates ในช่วง 0..1 (อาจมี tolerance เล็กน้อยนอก canvas ถ้าจำเป็น)
- `t`: elapsed timestamp หรือ relative timestamp
- `p`: pressure 0..1 เมื่ออุปกรณ์ส่งค่า
- `tiltX`, `tiltY`, `twist`: optional ตามการรองรับของ browser/device
- `pointerType`: pen/touch/mouse
- `width`: pen width/configuration
- `color`: ink color token/value

ควรเก็บ `rawPoints` และข้อมูล canvas metadata แยกจาก `renderPoints` ที่ผ่าน smoothing

## 7. Thai and Unicode Rendering Strategy

ภาษาไทยไม่ควรวางด้วยการสุ่ม code point ทีละตัวในแนว baseline เพราะสระ/วรรณยุกต์มี positioning และ shaping rules

แนวทางที่แนะนำ:

1. เก็บ text เป็น Unicode string และ normalize ตามนโยบายที่ชัดเจน (เก็บ original text; normalized form ใช้สำหรับ lookup/index)
2. ใช้ `Intl.Segmenter` หรือ library ที่ผ่านการทดสอบเพื่อแบ่ง grapheme cluster; ห้ามใช้ UTF-16 code-unit iteration แบบง่าย
3. ใช้ HarfBuzz WASM หรือ shaping engine ที่มีผลทดสอบภาษาไทย เพื่อแปลงข้อความเป็น positioned glyph runs
4. ใช้ output ของ shaping engine เช่น glyph IDs, cluster mapping, advances และ offsets เป็นตำแหน่งอ้างอิง
5. แทน glyph image/path ด้วย handwriting sample ที่เลือกจาก Dataset โดยรักษาตำแหน่ง/offset ของ shaping output
6. ใช้ sample metrics/anchor adjustments เพื่อปรับ baseline, mark anchors และ side bearings อย่างมีขอบเขต
7. ถ้าขาด sample ให้ fallback ไปยัง reference/system glyph และทำเครื่องหมายใน Preview/coverage report

การใช้ reference shaping font เป็นเพียงตัวช่วยเรื่อง shaping/ตำแหน่ง ไม่ควรนำรูปร่าง reference font มาแสดงแทน sample โดยไม่แจ้งผู้ใช้

### Thai test corpus

ต้องมีข้อความที่ครอบคลุมอย่างน้อย:

- กา, เก, แก, โก, ใจ, ไฟ (สระหน้า/หลัง)
- กิ, กี, กึ, กื (สระบน)
- กุ, กู (สระล่าง)
- ก่า, ก้า, ก๊า, ก๋า (วรรณยุกต์)
- น้ำ, เก่ง, เสื้อ, ผู้ใหญ่, สวัสดี (องค์ประกอบหลายตำแหน่ง)
- ๆ ฯ ์ ํ และเครื่องหมายวรรคตอนที่รองรับ

ต้องตรวจทั้งรูปภาพและการอ่านข้อความจริง ไม่ใช้เพียง snapshot ที่ผ่านสายตาครั้งเดียว

## 8. Randomization Engine

Randomization ต้อง deterministic เมื่อใช้ seed และ dataset version เดิม

Inputs:
- text/shaped runs
- available samples per glyph or grapheme
- render mode
- variation amount
- seed
- adjacent/sequence context

Algorithm:
1. สร้าง seeded PRNG ไม่ใช้ `Math.random()` แบบ global สำหรับผลลัพธ์ที่ต้อง reproducible
2. หา candidate samples ที่ `active=true` และผ่าน quality status
3. คำนวณ weight จาก user weight, quality score และ mode profile
4. ลดโอกาสเลือก variant ซ้ำติดกันเมื่อมี candidate เพียงพอ
5. เลือก candidate โดยไม่ทำให้ไม่มีทางเลือกกรณี pool มี sample เดียว
6. ปรับ geometry ด้วย bounded transforms: scale, rotation, offset, baseline jitter และ spacing jitter
7. รักษา anchor/mark placement ของภาษาไทย
8. เก็บ render manifest เช่น seed, sample IDs, dataset revision และ config เพื่อ reproducibility

ห้ามสุ่ม transform ที่ทำให้ mark หลุด, glyph ทับกันจนอ่านไม่ได้ หรือ baseline drift มากเกิน threshold

### Modes

- Natural: ความแปรผันเล็กน้อยและมีข้อจำกัดสูง
- Realistic: variation ปานกลางถึงสูงแต่รักษา readability
- Clean: ใช้ sample ที่ quality สูงและ transform น้อย
- Random: เพิ่มความหลากหลายโดยยังรักษา layout rules
- Consistent: พยายามคงรูปแบบ/variant ในคำหรือเอกสารเดียวกัน

ค่าตัวเลขของแต่ละ mode ให้ calibrate จาก Dataset จริง ไม่กำหนดแบบเดาสุ่มตั้งแต่ต้น

## 9. Local Database

ใช้ Dexie.js บน IndexedDB โดยมี versioned schema และ migration tests

Stores ที่แนะนำ:
- `glyphCatalog`
- `glyphSamples`
- `strokePayloads`
- `compositionSamples`
- `collectionSessions`
- `renderProjects`
- `fontProjects`
- `exportJobs`
- `syncOutbox`
- `syncMetadata`

บันทึก sample metadata และ stroke payload ให้สัมพันธ์กันด้วย stable IDs และใช้ transaction เพื่อไม่ให้ metadata ชี้ไปยัง payload ที่ไม่มีอยู่

## 10. Cloud Architecture

Supabase เป็น optional. Cloud เก็บ metadata ใน Postgres และ payload files ใน private Storage bucket

- Auth: เปิดใช้เมื่อผู้ใช้เลือก Connect Cloud
- RLS: ทุก row ผูก `owner_id = auth.uid()`
- Storage: private bucket, object path ตาม owner/project/sample ID
- Client: ใช้ anon key ได้; ห้าม service-role key ใน browser
- Sync: client ส่ง operations ที่มี operation ID และ revision
- Server: validate ownership, MIME/type, size limit และ object path

ไม่ส่ง raw handwriting payload ไป analytics หรือ logging

## 11. Sync Protocol

- Local save สร้าง entity revision และ outbox operation
- Sync worker อ่าน pending operations ตามลำดับ dependency
- ใช้ deterministic object key หรือ idempotency key ป้องกัน duplicate uploads
- Upload object แล้ว upsert metadata โดยใช้ stable sample ID
- Mark operation synced เมื่อ metadata และ object พร้อมทั้งคู่
- Retry ด้วย exponential backoff + jitter
- Conflict: ตรวจ revision/updated_at; เก็บ remote/local version เป็น conflict set ห้าม silent overwrite
- Delete: ใช้ tombstone ก่อน purge เพื่อให้ลบข้ามอุปกรณ์ได้

## 12. Export Architecture

MVP:
- Renderer สร้าง SVG scene
- PNG: rasterize SVG/canvas ด้วย resolution ที่ผู้ใช้เลือก
- PDF: แปลง scene ไป PDF ด้วย library ที่รองรับ vector/text/image และทดสอบภาษาไทย
- Export files ทำใน browser เมื่อเป็นไปได้

Advanced font export:
- แยก `FontExporter` interface จาก UI
- glyph sample centerline ต้องแปลงเป็น closed outline/contours; ห้ามนำ open stroke path ไปใส่ cmap โดยตรง
- สร้าง glyph metrics, cmap และ Unicode mapping
- จัดการ mark anchors และ GPOS/GSUB สำหรับภาษาไทย
- สร้าง alternates/contextual substitutions หากรองรับ
- ทดสอบกับ browser, office suite และ font validation tools
- ห้ามประกาศพร้อมใช้งานหากไม่มี test corpus/interoperability report

FontTools/FontForge เป็นตัวเลือกสำหรับ build pipeline; ก่อนเลือกต้องทำ spike ตรวจ license, packaging, runtime constraints และการทำงานแบบ local/private

## 13. Security and Privacy

- Local data เป็น private ต่อ browser profile/device
- Cloud sync ต้อง opt-in และแสดงสิ่งที่จะอัปโหลด
- Supabase RLS บังคับ owner isolation
- Storage bucket เป็น private และใช้ signed URLs อายุสั้นเมื่อจำเป็น
- ห้ามเขียน strokes หรือข้อความส่วนตัวลง console/log
- Export/backup ต้องบอกว่ามีข้อมูลอะไรบ้าง
- มี flow ลบข้อมูล Cloud และ Local แยกกัน พร้อมยืนยัน

## 14. Performance Targets (initial engineering targets)

- Pointer drawing preview: เป้าหมาย 60 FPS บนอุปกรณ์ระดับกลาง โดยไม่บังคับบนอุปกรณ์เก่า
- Persist stroke: ทำหลังจบ stroke หรือ batch interval ไม่เขียนทีละ pointer event
- Load library: paginate/virtualize เมื่อจำนวน sample มาก
- Render preview: debounce text/config updates และยกเลิกงานเก่าที่ไม่ใช้แล้ว
- Dataset asset: แยก metadata จาก vector payload เพื่อลด initial load

ค่าเหล่านี้เป็น engineering targets ที่ต้องยืนยันด้วย profiling ไม่ใช่คำรับประกันข้ามทุกอุปกรณ์
