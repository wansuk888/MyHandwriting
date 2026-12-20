# Implementation Log

## Prompt 01 — Project Foundation

Created the Next.js App Router foundation, six workspace routes, project scripts, tests and CI checks. The latest foundation CI run passed lint, typecheck, unit tests and production build.

## Prompt 02 — Design System and App Shell

Implemented:
- Responsive application shell with desktop sidebar, tablet icon rail, mobile bottom navigation and a mobile More menu.
- Active route states, skip link, keyboard focus styles and accessible navigation labels.
- Light, Dark and System appearance preference persisted in browser local storage.
- Semantic design tokens and shared styles for surfaces, controls, status, errors and responsive layout.
- Shared Button, Input, Card, Badge, Dialog, Toast, EmptyState, LoadingState and ErrorState components.
- Dashboard empty state that links to Collect without inventing samples or statistics.
- Explicit Coming later placeholder treatment for incomplete work areas.

Not implemented in this prompt:
- Handwriting capture, IndexedDB persistence, glyph data, renderer, cloud sync or font generation.
- Functional actions for work areas whose underlying services do not exist yet.

### UI verification

Run `npm run dev`, then inspect these viewport widths in browser responsive mode:
- 360 px: mobile bottom navigation and More menu.
- 768 px: compact tablet navigation rail.
- 1440 px: full desktop sidebar and workspace layout.

Also verify theme selection (System / Light / Dark), keyboard focus order, active navigation state, and that the Dashboard Collect links navigate to `/collect`.
