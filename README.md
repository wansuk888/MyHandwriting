# MyHandwriting

เว็บแอปส่วนตัวสำหรับเก็บตัวอย่างลายมือ และจัดการข้อมูลลายเส้นตาม Product Specification โดยยึดแนวทาง local-first

## Current implementation

- Next.js App Router, React, TypeScript และ Tailwind CSS
- Responsive App Shell: desktop sidebar, tablet navigation rail และ mobile bottom navigation
- Light / Dark / System theme ผ่าน semantic CSS variables
- Shared UI components สำหรับปุ่ม ฟอร์ม การ์ด dialog และสถานะ
- Local IndexedDB database ผ่าน Dexie พร้อม domain types และ repository layer
- Collect workspace สำหรับวาดและบันทึก raw pointer strokes จาก pen, touch หรือ mouse
- Glyph Library สำหรับค้นหา/กรอง catalog, เปรียบเทียบ variants, แก้ metadata และจัดการ random-pool eligibility\n- Thai Shaping Lab สำหรับตรวจ Unicode clusters, HarfBuzz glyph IDs/positions และ sample-aware rendering
- Experimental Randomized Handwriting Renderer แยกจาก UI: seeded PRNG, 5 rendering modes, weighted sample selection, bounded transforms, Thai mark-safe placement และ render manifest\n- Handwriting Studio สำหรับจัดข้อความลงกระดาษ Auto/A4/Letter/Custom, ปรับ typography และ seed, บันทึก RenderProject ใน IndexedDB และ export PNG/SVG/PDF ในเครื่อง\n- Coverage Analyzer สำหรับ single-glyph coverage พร้อม threshold ที่ปรับได้ และสรุป composition/word records แยกต่างหาก
- Vitest, ESLint, TypeScript checks และ GitHub Actions

## Architecture and scope

โปรเจกต์ใช้ local-first architecture ข้อมูล glyph, sample และ raw stroke payload ถูกจัดเก็บใน IndexedDB ของ browser/device นั้น ๆ ยังไม่มี Cloud Sync หรือ TTF/OTF font export หรือการคำนวณ missing-word coverage จาก target-word catalog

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

Copy `.env.example` to `.env.local` when local environment overrides are needed. No backend credentials are required for the current local-first implementation. Do not place service-role keys or other secrets in client-exposed variables.
