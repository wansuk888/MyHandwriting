# MyHandwriting — All Development Prompts

ใช้ตามลำดับ Prompt 00–12 โดยอ่าน docs/ ก่อนเริ่ม และส่งแต่ละ prompt ให้ AI Coding Assistant ทีละงาน


---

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


---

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


---

# Prompt 02 — Design System และ App Shell

สร้าง UI foundation และ navigation ของ MyHandwriting ตาม `docs/UX_UI_SPEC.md`

ขอบเขต:
- AppShell, Sidebar/Bottom navigation, Topbar
- Light/Dark/System theme ผ่าน design tokens
- Responsive breakpoints สำหรับ mobile/tablet/desktop
- Shared components: Button, Input, Card, Badge/Status, Dialog, Toast, EmptyState, LoadingState, ErrorState
- สร้างหน้า placeholder ทั้ง 6 หน้า โดยไม่สร้าง feature logic ปลอม
- Dashboard empty state ที่ชวนเริ่ม Collect

แนวทางภาพ:
- quiet creative workspace, minimal, professional
- พื้นที่ทำงานและ canvas สำคัญกว่าการ์ดตกแต่ง
- ใช้ semantic CSS variables ไม่ hardcode สีทุก component
- รองรับภาษาไทยและอังกฤษด้วย font fallback ที่เหมาะสม
- ไม่ใช้ emoji เป็นไอคอน UI; ใช้ icon library ที่มีอยู่หรือเพิ่มอย่างมีเหตุผล

ข้อกำหนดคุณภาพ:
- ทุก navigation ทำงานจริง
- active route แสดงชัด
- keyboard focus และ accessible labels
- ไม่มีปุ่มที่ดูคลิกได้แต่ไม่ทำงาน; placeholder ให้ระบุ disabled/coming later
- ตรวจ responsive ที่ 360px, 768px และ 1440px

ก่อนจบให้แนบภาพหน้าจอหรือระบุวิธีตรวจ UI พร้อมรัน lint/typecheck/test/build


---

# Prompt 03 — Local Database และ Domain Types

สร้าง data layer แบบ Local-first ตาม `docs/DATA_MODEL.md` และ Architecture

งาน:
1. กำหนด TypeScript domain types สำหรับ GlyphCatalog, GlyphSample, StrokePayload, CompositionSample, CollectionSession, RenderProject, FontProject และ SyncOutbox
2. ติดตั้ง/ตั้งค่า Dexie.js หากยังไม่มี และสร้าง versioned IndexedDB schema
3. สร้าง repository interfaces/implementations แยกจาก React components
4. เพิ่ม migration strategy และ schema version
5. สร้าง CRUD สำหรับ glyph catalog, glyph samples และ stroke payloads
6. บันทึก metadata+payload ใน transaction เดียว
7. เพิ่ม unit/integration tests สำหรับ create/read/update/delete, reload persistence และ migration

กฎข้อมูล:
- IDs เป็น UUID และคงเดิมข้าม Local/Cloud
- raw strokes แยกจาก processed preview
- original text แยกจาก normalized lookup text
- ลบด้วย soft-delete/tombstone ก่อน purge
- ห้ามเก็บ sample payload เต็มใน console logs
- ห้ามสร้าง mock sample ที่แสดงว่าเป็นลายมือผู้ใช้

ยังไม่เชื่อม Supabase ในขั้นตอนนี้

Acceptance: สร้าง sample พร้อม strokes, reload browser context แล้วอ่านกลับได้; metadata และ payload ต้องไม่ orphan เมื่อ transaction fail

รัน typecheck/lint/tests และรายงาน schema ที่สร้างพร้อมเหตุผลของ index


---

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


---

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


---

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


---

# Prompt 07 — Randomized Handwriting Renderer

สร้าง rendering engine แยกจาก UI ตามผล Technical Spike ที่อนุมัติแล้ว

เป้าหมาย:
- รับ shaped glyph runs และ mapping กลับไปยัง source cluster
- เลือก active sample จาก Glyph Library
- รักษา HarfBuzz advances/offsets และ mark positioning
- ใช้ sample metrics/anchors สำหรับ baseline และ mark adjustment
- seeded PRNG เพื่อ reproducibility
- render manifest เก็บ seed, dataset revision, config และ selected sample IDs
- โหมด Natural, Realistic, Clean, Random, Consistent
- bounded geometric variation: scale, rotation, baseline/spacing jitter
- adjacent duplicate avoidance เมื่อมี candidate มากพอ
- missing glyph fallback ที่มองเห็นได้และรายงาน coverage

กฎ:
- renderer ห้ามแก้ raw source samples
- ห้ามสุ่ม transform จนสระ/วรรณยุกต์ผิดตำแหน่ง
- same seed + same dataset revision + same config ต้องได้ manifest/output เดิม
- หากมี sample เดียวให้ render ได้ ไม่ throw
- ใช้ sample จริงเท่านั้น; ห้ามวาด glyph ปลอมแทนผู้ใช้โดยไม่แจ้ง

เพิ่ม unit tests สำหรับ deterministic seed, weighting, inactive samples, no-sample case, Thai marks และ adjacent variants


---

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


---

# Prompt 09 — Optional Supabase Cloud Backup and Sync

เพิ่ม Cloud Sync แบบ opt-in โดยไม่เปลี่ยนให้ Cloud เป็น dependency ของ Local features

ก่อนเริ่ม:
- ตรวจ Supabase project/schema เดิม ถ้ามี
- อ่าน env naming ที่ใช้จริง
- ห้ามแสดงหรือขอ service-role key ใน client

งาน:
1. Supabase Auth optional connection flow
2. SQL migrations สำหรับ metadata tables ตาม Data Model
3. RLS policies บังคับ owner isolation ทุกตาราง
4. private Storage bucket และ object path แบบ owner/project/sample/revision
5. SyncOutbox และ sync engine พร้อม retry/backoff/jitter
6. idempotency operation IDs และ stable entity IDs
7. conflict detection ด้วย revisions; เก็บทั้ง local/remote version และแสดง UI ให้เลือก
8. tombstone สำหรับ delete propagation
9. UI แสดง Pending/Synced/Failed/Conflict และ Last synced
10. explicit enable/disable sync และการ disconnect

Privacy/Security:
- ผู้ใช้ต้องกดเปิด Sync เองและเห็นคำอธิบายข้อมูลที่จะถูกอัปโหลด
- ห้าม sync raw payload ถ้าผู้ใช้ไม่ได้เปิด sync
- ห้ามใช้ public bucket
- ห้ามใช้ service-role key ใน browser bundle
- ตรวจ RLS/Storage policies ด้วย automated tests หรือ SQL checks
- ลบ Cloud data แยกจาก Local data พร้อม confirmation

ทดสอบ offline edits -> reconnect, duplicate retries, conflict, permission denied, partial upload failure และ cross-device restore


---

# Prompt 10 — TTF/OTF Font Export Technical Spike

ทำเป็น research/prototype แยก ห้ามผูกปุ่ม Export TTF/OTF ให้ผู้ใช้ใช้งานจริงจนกว่าจะผ่านเกณฑ์

ศึกษาและทดลอง:
- แปลง centerline strokes เป็น closed outline contours ที่ใช้ใน font glyph ได้
- สร้าง glyph metrics, advance width, side bearings และ Unicode cmap
- จัดการ mark anchors และ GPOS สำหรับสระ/วรรณยุกต์ไทย
- สร้าง GSUB alternate/contextual substitution (เช่น stylistic/contextual alternates) เท่าที่รองรับ
- ตรวจความสามารถของ FontTools/FontForge และวิธีรันแบบ local/private
- ประเมิน license, runtime size, build time และ compatibility
- สร้าง sample TTF/OTF จาก glyph ชุดเล็กและทดสอบใน browser/font viewer/office suite อย่างน้อย 2 โปรแกรม

ต้องรายงาน:
- what works / what does not
- output sample and validation results
- Thai shaping limitations
- OpenType feature support by application
- privacy implications
- recommended implementation architecture
- estimate of remaining engineering work (เป็น effort category ไม่ต้องเดาเวลา)

ข้อห้าม:
- ห้ามนำ raster PNG มาใส่เป็น glyph โดยอ้างว่าเป็น vector font
- ห้ามบอกว่า random alternates ใช้งานได้ทุกโปรแกรมโดยไม่ทดสอบ
- ห้ามส่ง Dataset ขึ้น server โดยไม่จำเป็นและไม่ได้รับอนุญาต
- หากยังไม่ผ่าน ให้คง Font Manager เป็น Experimental/Disabled


---

# Prompt 11 — Backup, Import/Export Dataset และ Settings

ทำระบบสำรอง/กู้คืน Dataset และ Settings ตาม Data Model

งาน:
- Export ZIP backup พร้อม manifest, schema version และ checksum
- Import wizard: inspect -> validate -> preview counts/conflicts -> confirm -> transactional import
- import policy: skip existing, duplicate as new, replace with explicit warning
- ตรวจ malformed JSON, missing payload, checksum mismatch และ oversized files
- Settings: theme, language, storage info, Cloud sync status, privacy actions
- แยก Delete Local Data และ Delete Cloud Data
- แจ้งเตือน storage usage/quota เท่าที่ browser รองรับ

ข้อกำหนด:
- import ล้มเหลวต้องไม่ทำให้ข้อมูลเดิมเสีย
- ห้าม overwrite IDs แบบเงียบ ๆ
- backup ต้องเปิดอ่าน manifest ได้โดยไม่ต้อง import
- อย่าใส่ secrets/session tokens ใน backup

เพิ่ม tests สำหรับ valid backup, invalid backup, duplicate IDs, partial payload, checksum mismatch และ rollback


---

# Prompt 12 — Final QA, Accessibility และ Release Readiness

ตรวจสอบ MyHandwriting ทั้งระบบเทียบกับเอกสารใน `docs/`

ทำรายการตรวจ:
- routes และ navigation ทุกหน้า
- responsive 360px/768px/1440px
- Collect pointer behavior, save/reload, no-pressure fallback
- IndexedDB migrations, backup/import
- Glyph Library/coverage correctness
- Thai shaping corpus visual review
- Randomizer reproducibility และ quality limits
- PNG/SVG/PDF export integrity
- offline behavior และ service worker cache safety
- Supabase RLS/Storage access (ถ้าเปิด Cloud)
- keyboard navigation, accessible names, focus, contrast, aria-live
- console errors, failed requests, loading/error/empty states
- performance profiling สำหรับ library และ renderer
- dependency/license audit

ห้ามแก้ปัญหาด้วยการลบ feature หรือเปลี่ยน architecture ใหญ่โดยไม่รายงานก่อน

ส่งมอบ:
1. QA report (pass/fail/blocked)
2. รายการ bug ที่แก้และไฟล์ที่เปลี่ยน
3. test/lint/typecheck/build outputs
4. known limitations
5. deployment instructions และ environment variable names (ไม่ใส่ secrets)
6. release recommendation: ready / ready with limitations / not ready

TTF/OTF ต้องคง Experimental/Disabled หาก technical spike และ interoperability tests ยังไม่ผ่าน
