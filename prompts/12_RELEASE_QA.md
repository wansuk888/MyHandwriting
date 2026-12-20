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
