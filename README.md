# MyHandwriting

เว็บแอปส่วนตัวสำหรับเก็บตัวอย่างลายมือ และจัดการข้อมูลลายเส้นตาม Product Specification โดยยึดแนวทาง local-first

## Current implementation

- Next.js App Router, React, TypeScript และ Tailwind CSS
- Responsive App Shell: desktop sidebar, tablet navigation rail และ mobile bottom navigation
- Light / Dark / System theme ผ่าน semantic CSS variables
- Shared UI components สำหรับปุ่ม ฟอร์ม การ์ด dialog และสถานะ
- Local IndexedDB database ผ่าน Dexie พร้อม domain types และ repository layer
- Collect workspace สำหรับวาดและบันทึก raw pointer strokes จาก pen, touch หรือ mouse
- Glyph Library สำหรับค้นหา/กรอง catalog, เปรียบเทียบ variants, แก้ metadata และจัดการ random-pool eligibility
- Thai Shaping Lab สำหรับตรวจ Unicode clusters, HarfBuzz glyph IDs/positions และ sample-aware rendering
- Experimental Randomized Handwriting Renderer แยกจาก UI: seeded PRNG, 5 rendering modes, weighted sample selection, bounded transforms, Thai mark-safe placement และ render manifest
- Handwriting Studio สำหรับจัดข้อความลงกระดาษ Auto/A4/Letter/Custom, ปรับ typography และ seed, บันทึก RenderProject ใน IndexedDB และ export PNG/SVG/PDF ในเครื่อง
- Optional Cloud Backup and Sync ผ่าน Supabase Auth, Postgres RLS และ private Storage; ปิดไว้โดยค่าเริ่มต้น
- Coverage Analyzer สำหรับ single-glyph coverage พร้อม threshold ที่ปรับได้ และสรุป composition/word records แยกต่างหาก
- Vitest, ESLint, TypeScript checks และ GitHub Actions

## Architecture and scope

โปรเจกต์ใช้ local-first architecture ข้อมูล glyph, sample และ raw stroke payload ถูกจัดเก็บใน IndexedDB ของ browser/device นั้น ๆ Cloud Sync เป็น optional opt-in feature แยกจาก Local features และจะไม่อัปโหลดข้อมูลจนกว่าจะเชื่อมบัญชีและเปิด Sync เอง ต้องตั้งค่า Supabase project แยกก่อน ดู `docs/CLOUD_SYNC.md` สำหรับ migration, environment และข้อจำกัด การ export TTF/OTF และการคำนวณ missing-word coverage จาก target-word catalog ยังไม่อยู่ใน scope

ดูรายละเอียดใน `docs/` และลำดับงานใน `prompts/`

## Requirements

- Node.js 20.9 ขึ้นไป
- npm

## Setup

```bash
npm install
npm run dev
```

เปิด `http://localhost:3000`

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript checks |
| `npm test` | Run unit tests |
| `npm run test:watch` | Run tests in watch mode |
| `npm run check` | Run lint, typecheck, tests and build |

## Environment

Copy `.env.example` to `.env.local` when local environment overrides are needed. Local features work without backend credentials. Cloud Sync requires `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; leave them empty to keep the app local-only. Never place a service-role key, secret key, or private credential in a `NEXT_PUBLIC_` variable.
