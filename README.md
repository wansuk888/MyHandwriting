# MyHandwriting

เว็บแอปส่วนตัวสำหรับเก็บตัวอย่างลายมือ และนำข้อมูลลายเส้นของผู้ใช้ไปจัดการและประมวลผลตาม Product Specification

## Current implementation

- Next.js App Router, React และ TypeScript
- Tailwind CSS และ Lucide icons
- Responsive App Shell: desktop sidebar, tablet navigation rail และ mobile bottom navigation
- Light / Dark / System theme ผ่าน semantic CSS variables
- Shared UI components: Button, Input, Card, Badge, Dialog, Toast, Empty/Loading/Error states
- Dashboard empty state ที่พาไปหน้า Collect โดยไม่สร้างข้อมูลตัวอย่างปลอม
- Vitest, ESLint, TypeScript checks และ GitHub Actions

## Architecture and scope

โปรเจกต์ใช้แนวทาง local-first ตามเอกสารสถาปัตยกรรม ปัจจุบันมีเพียง UI foundation และ route placeholders เท่านั้น การจัดเก็บ IndexedDB, drawing/capture, handwriting renderer, Cloud Sync และ font export ยังไม่ถูก implement

## Requirements

- Node.js 26 LTS (หรือ Node.js 20.9 ขึ้นไป)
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

Copy `.env.example` to `.env.local` when local environment overrides are needed. No backend credentials are required for the current foundation. Do not place Supabase service-role keys or other secrets in client-exposed variables.
