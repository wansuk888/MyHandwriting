# MyHandwriting

เว็บแอปส่วนตัวสำหรับเก็บตัวอย่างลายมือ และนำข้อมูลลายเส้นของผู้ใช้ไปจัดการและประมวลผลตาม Product Specification

## Current foundation

- Next.js App Router, React และ TypeScript
- Tailwind CSS สำหรับ styling
- หน้าเริ่มต้น 6 ส่วน: Dashboard, Collect, Glyph Library, Studio, Font Manager และ Settings
- Vitest สำหรับ unit tests
- ESLint และ TypeScript checks
- GitHub Actions สำหรับตรวจ lint, typecheck, tests และ production build

โปรเจกต์ใช้แนวทาง local-first ตามเอกสารสถาปัตยกรรม แต่การจัดเก็บ IndexedDB, Cloud Sync, handwriting renderer และ font export ยังไม่ถูก implement ใน foundation นี้

## Requirements

- Node.js 26 LTS (หรือ Node.js 20.9 ขึ้นไป)
- npm

## Setup

```bash
npm install
npm run dev
```

เปิด `http://localhost:3000`

คำสั่ง `npm install` จะสร้าง `package-lock.json` จาก dependency versions ที่กำหนดไว้ ควรเก็บ lockfile ที่ได้ไว้ใน Git เมื่อเริ่มติดตั้ง dependency ในสภาพแวดล้อมพัฒนา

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

## Project structure

```text
src/
  app/          App Router routes and layouts
  components/   Reusable presentation components
  lib/          Shared application configuration and utilities
  modules/      Domain modules grouped by responsibility
  styles/       Additional style resources
  types/        Shared TypeScript types
tests/
  unit/         Unit tests
  integration/  Integration tests (later phase)
```

## Environment

Copy `.env.example` to `.env.local` when local environment overrides are needed. No backend credentials are required for this foundation. Do not place Supabase service-role keys or other secrets in client-exposed variables.

## Scope boundaries

This stage creates the application foundation and route placeholders only. It does not add fabricated handwriting samples, Cloud Sync, IndexedDB persistence, or Font Generator functionality.
