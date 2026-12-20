# Release QA Report — Prompt 12

**Assessment date:** 20 December 2026  
**Branch:** `main`  
**Reviewed commit:** `fb1e4c3a3a4ec944f9b139b5b147b7e7dcb320fb`  
**GitHub Actions:** [CI run 50613943550](https://github.com/wansuk888/MyHandwriting/actions/runs/50613943550) — completed successfully.

## Executive decision

**Release recommendation: NOT READY for production release.**

The repository's automated quality pipeline passes, and a major stylesheet regression found during QA was repaired. However, production readiness cannot be confirmed without real browser/device testing, an offline strategy decision, a reproducible dependency lockfile and full dependency/license review. Cloud Sync is also not ready for production use because no dedicated Supabase project has been configured and tested.

The app remains suitable for further local-first preview and controlled testing, subject to the manual checks below. This assessment does not claim that Android Chrome, iPadOS Safari, assistive technology, or live Supabase have been tested.

## QA matrix

| Area | Result | Evidence and remaining work |
|---|---|---|
| Routes and navigation | PARTIAL | Dashboard, Collect, Glyph Library, Studio, Font Manager and Settings have page routes and appear in the workspace route configuration. The home route redirects to Dashboard. Thai Shaping Lab has a direct route but is not part of the workspace navigation list; confirm whether it is intentionally a diagnostic-only page. Browser navigation was not exercised. |
| Responsive 360 / 768 / 1440 px | PARTIAL | Responsive CSS and breakpoints are present, including small-screen, tablet and wide-screen rules. No actual browser viewport rendering or interaction test was run at these widths. |
| Collect pointer behavior | PARTIAL | Unit tests cover pointer normalization, touch/pen/mouse classification, non-default pressure handling, resize-stable coordinates, clamping, pointer cancellation and undo/redo. The cancellation test confirms the current implementation retains the partial stroke. Stylus and touch behavior on physical devices remains unverified. |
| Collect save and reload | PARTIAL | IndexedDB repository tests cover atomic sample + stroke writes, rollback, and persistence after closing/reopening the database. The end-to-end UI flow has not been tested in a real browser. |
| No-pressure fallback | PASS (automated) | Tests verify that mouse input and default/unavailable pressure values do not create fabricated pressure values. Physical-device capability detection remains unverified. |
| IndexedDB migrations | PASS (automated) | Schema version is 3. Tests cover the v1 to v2 metadata migration, repository operations, rollback and reopen persistence. Version 3 adds the sync conflict store without a data backfill. Real browser upgrade behavior remains unverified. |
| Backup and import | PARTIAL | Unit tests cover archive/manifest generation, malformed archives, checksum mismatch, missing payloads, conflict policies, replacement and transaction rollback. Android download, iPadOS file picker/restore, large archives and low-storage behavior remain untested. |
| Glyph Library and coverage | PARTIAL | Unit tests cover filtering, coverage calculations and random-pool eligibility. No visual review with a realistic large personal dataset was performed. |
| Thai shaping corpus | PARTIAL | The HarfBuzz integration test shapes the current Thai corpus and checks cluster mapping and glyph positions. Visual snapshots and review by a Thai reader at consistent zoom/size have not been completed. |
| Randomizer | PASS (automated) | Tests cover seeded determinism, weighting, inactive/deleted sample exclusion, single-sample handling, adjacent duplicate avoidance, Thai mark placement, raw-data immutability and dataset revision stability. Performance/quality under a large real dataset remains unprofiled. |
| PNG / SVG / PDF exports | PARTIAL | Automated tests cover SVG injection resistance and PDF byte generation. PNG rasterization and all download/visual-integrity flows still require browser testing, especially Android Chrome and iPadOS Safari. PDF output uses vector outlines and does not preserve selectable Unicode text. |
| Offline and Service Worker | BLOCKED | The repository contains no Service Worker, registration or web app manifest. Local IndexedDB and optional Sync retry behavior are implemented, but offline cold launch, application-shell caching and cache-update safety are not provided or verified. |
| Supabase RLS and Storage | BLOCKED | A SQL security contract and automated source-level tests exist. The repository documentation confirms that no dedicated MyHandwriting Supabase project is attached and the migration has not been applied remotely. Live Auth, two-user RLS isolation, Storage permissions, interrupted uploads and cross-device restore have not been tested. |
| Keyboard and accessible names | PARTIAL | The shell provides a skip link, landmarks, navigation labels and current-page state; form controls have labels; status/error messages use status or alert semantics. Dialog focus trapping and focus restoration were added. The handwriting canvas is exposed as an image and does not provide a keyboard drawing alternative, so the core Collect interaction is not fully keyboard-operable. |
| Focus and screen-reader behavior | PARTIAL | Dialog keyboard focus handling was improved in this QA pass. No complete keyboard traversal, screen-reader session, or assistive-technology test was performed. |
| Contrast | BLOCKED | Theme tokens and Light/Dark styles exist, but no measured WCAG contrast audit was performed for all text, states and controls. |
| Console errors and failed requests | BLOCKED | No live browser session was available for inspecting the console, network panel, or browser runtime errors. |
| Loading, error and empty states | PARTIAL | Shared loading, error and empty-state components are present and used in workspace flows. Their actual runtime behavior was not E2E-tested. |
| Performance profiling | BLOCKED | The library uses pagination and the renderer has correctness tests, but there are no measured profiling results for large datasets or constrained mobile devices. |
| Dependency and license audit | BLOCKED | No committed `package-lock.json` is present. CI creates a lockfile during each run before installing dependencies, so transitive dependency resolution is not locked in the repository. Selected third-party license texts are present under `docs/licenses`, but there is no complete transitive license inventory or dependency vulnerability audit in the CI workflow. |
| TTF / OTF font export | PASS (scope control) | The production Font Manager remains disabled/placeholder. The font export spike remains experimental and uses synthetic fixtures; it is not represented as a production-ready feature. |

## Findings and fixes made during Prompt 12

### 1. Critical stylesheet regression — fixed

Git history showed that the full application stylesheet from Prompt 04 had been replaced in later prompts by narrower feature-specific stylesheets. The current stylesheet had only 243 lines and lacked the shared app shell, dashboard, Collect and base design-system styles; it also lacked the Tailwind import.

The stylesheet was reconstructed by combining:
- The complete shared application stylesheet from the Prompt 04 commit.
- Glyph Library, Thai Shaping Lab and randomized-renderer styles from the Prompt 07 commit.
- Studio, Cloud Sync and Backup styles from the Prompt 11 commit.

The merged stylesheet now contains the Tailwind import, theme tokens, shared app shell, Collect, Glyph Library, Thai Shaping Lab, Renderer, Studio, Cloud Sync and Backup styles. A regression test was added to ensure these critical selectors, responsive breakpoints and reduced-motion support remain present.

### 2. Document language — fixed

The root document language was changed from Thai to English because the implemented interface is English and Thai UI translation is not implemented. This improves the language metadata announced by assistive technology; it does not translate the interface.

### 3. Dialog focus behavior — improved

The shared dialog now handles Escape, traps Tab/Shift+Tab navigation within the modal, and restores focus to the previously focused element after closing. This passed the repository CI pipeline but still needs manual assistive-technology testing.

### 4. Local-first status wording — fixed

The shell and Settings previously used labels that implied Cloud Sync was always disconnected. They now describe the architecture as Local-first and Cloud Sync as optional, avoiding a stale status claim when a user enables Sync.

## Files changed

- `src/app/globals.css` — restored and merged shared and feature styles.
- `tests/unit/stylesheet-integrity.test.ts` — added regression checks for global stylesheet integrity.
- `src/app/layout.tsx` — corrected the document language to English.
- `src/components/ui/dialog.tsx` — added modal focus trapping and focus restoration.
- `src/components/app-shell/app-shell.tsx` — corrected Local-first status labels.
- `src/app/(workspace)/settings/page.tsx` — corrected the Local-first status label.

No database schema, Supabase migration, data model or cloud-sync behavior was changed by Prompt 12.

## Automated verification

The latest GitHub Actions run for the reviewed commit completed successfully:

| Check | Result |
|---|---|
| Dependency installation | PASS |
| ESLint | PASS |
| TypeScript typecheck | PASS |
| Unit tests | PASS |
| Production build | PASS |

These are CI results, not a claim that the commands were executed on a physical Android or iPad device.

## Known limitations and release blockers

1. No manual browser/device validation has been completed for Android Chrome or iPadOS Safari.
2. Collect's drawing canvas has no keyboard-only alternative.
3. No measured contrast audit or full screen-reader test has been completed.
4. No Service Worker/offline app-shell caching strategy exists.
5. No Playwright/Cypress E2E suite is present for critical workflows.
6. No committed npm lockfile exists; transitive dependencies are not reproducibly pinned in the repository.
7. Full dependency vulnerability and transitive license audits are outstanding.
8. Performance has not been profiled using a large dataset on mobile hardware.
9. Cloud Sync must remain unconfigured/disabled until a dedicated Supabase project is provisioned, the migration and SQL contract are applied, and live multi-user/Storage tests pass.
10. TTF/OTF export remains Experimental/Disabled.

## Deployment instructions

### Local-only deployment

Requirements:
- Node.js 20.9 or later; the repository's `.nvmrc` currently selects Node.js 26.
- npm.

Commands:

```bash
npm install
npm run lint
npm run typecheck
npm test
npm run build
npm start
```

Environment variables:

| Variable | Purpose | Required |
|---|---|---|
| `NEXT_PUBLIC_APP_NAME` | App display name | No; defaults to MyHandwriting |
| `NEXT_PUBLIC_SUPABASE_URL` | Dedicated Supabase project URL | No for local-only |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key | No for local-only |

Leave the two Supabase variables empty for a local-first-only deployment. Never put a service-role key, secret key, database password or privileged credential in a `NEXT_PUBLIC_` variable.

### Optional Cloud Sync deployment

Before setting the Supabase variables:
1. Provision a dedicated Supabase project for MyHandwriting; do not reuse another application's project.
2. Apply `supabase/migrations/20261220000000_cloud_sync.sql`.
3. Run `supabase/tests/cloud_sync_security.sql`.
4. Configure the Supabase Auth Site URL and redirect allow-list for the deployed origin and `/settings`.
5. Set only the project URL and publishable key environment variables.
6. Redeploy, then complete the two-user RLS, private Storage, failure-retry and cross-device restore matrix in `docs/CLOUD_SYNC.md`.

Do not enable Cloud Sync for production users before the live security and recovery tests pass.

## Final recommendation

**NOT READY for production release.**

The automated repository checks pass and the major styling regression has been repaired. The next release gate is not another feature prompt: it is completion of device/browser E2E testing, keyboard/accessibility remediation, an explicit offline strategy, and reproducible dependency/license review. Cloud Sync and TTF/OTF must remain off/experimental until their separate production gates pass.
