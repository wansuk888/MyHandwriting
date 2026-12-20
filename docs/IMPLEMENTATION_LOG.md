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

### UI verification

Run npm run dev, then inspect these viewport widths in browser responsive mode:
- 360 px: mobile bottom navigation and More menu.
- 768 px: compact tablet navigation rail.
- 1440 px: full desktop sidebar and workspace layout.

Also verify theme selection (System / Light / Dark), keyboard focus order, active navigation state, and that Dashboard Collect links navigate to /collect.

## Prompt 03 — Local Database and Domain Types

Implemented:
- TypeScript domain models for glyph catalog, glyph samples, raw stroke payloads, composition samples, collection sessions, render projects, font projects and sync outbox records.
- Dexie.js IndexedDB database with ten stores and schema versions 1 and 2.
- Version 2 migration that backfills sample update timestamps and tombstone metadata.
- Repository interfaces and Dexie implementations for glyph catalog, glyph samples and stroke payloads.
- Atomic sample metadata + raw stroke writes, UUID validation, raw stroke validation, soft deletion and explicit purge.
- Unit/integration coverage for repository CRUD, transaction rollback, close/reopen persistence and version migration.

Schema and index rationale: see docs/LOCAL_DATABASE.md.

## Prompt 04 — Digital Handwriting Capture

Implemented:
- Replaced the Collect placeholder with a responsive capture workspace, target grapheme field, writing canvas, pen width/color controls, stroke count and Draft/Saved status.
- Pointer Events capture for pen, touch and mouse with pointer capture, pointer cancellation handling and in-memory point buffering.
- Normalized coordinates, relative timestamps, per-stroke pointer type, optional pressure and pen tilt metadata.
- Pressure handling that omits default/fallback values rather than claiming unsupported pressure data.
- Undo, redo, undoable Clear, Discard, and an unsaved-changes guard.
- Save creates or reuses a catalog record and writes sample metadata plus raw stroke payload in one IndexedDB transaction.
- Tests cover pointer normalization, pressure fallback, resize stability, pointer cancellation, history operations and grapheme validation.

Not implemented in this prompt:
- Multi-grapheme word-context collection UI, smoothing/processed geometry, cloud upload, AI or OCR.
- Physical-device verification with a real stylus or touch device.

See docs/LOCAL_CAPTURE.md for behavior and test notes.

## Prompt 05 — Glyph Library and Coverage Analyzer

Implemented:
- Replaced the Glyph Library placeholder with a local-first browser for actual IndexedDB catalog, sample, stroke and composition records.
- Added script, category, sample status and coverage filters, plus search across character, code point, script, category and mark class metadata.
- Added paginated glyph tiles with active/total sample counts and Missing / Low / Adequate coverage states.
- Added an adjustable adequate threshold (initial value 5; not a fixed quality standard).
- Added a detail dialog with same-frame normalized stroke previews and per-variant metadata editing.
- Added random-pool eligibility controls; only Active, non-deleted samples with positive random weight qualify.
- Added confirmation-based soft deletion while retaining raw stroke payloads.
- Added separate composition/word summary. Missing word coverage remains unavailable until a target-word catalog exists.
- Added unit tests for coverage thresholds, filtering, active-only coverage, random-pool eligibility, composition counts and soft deletion.

See docs/GLYPH_LIBRARY.md for coverage rules and current limitations.


## Prompt 06 — Unicode and Thai Shaping Technical Spike

Implemented:
- Unicode grapheme segmentation using native Intl.Segmenter with unicode-segmenter (UAX #29, Unicode 17.0.0) as a tested fallback.
- Separate original text and NFC-normalized lookup text; shaping retains the user's original input.
- Pinned harfbuzzjs 1.6.4 and bundled a local Noto Sans Thai Regular TTF with SIL OFL 1.1 license and attribution.
- Added a Thai corpus shaping adapter that returns glyph IDs, UTF-16 source clusters, GDEF classes, advances, offsets, reference paths and extents.
- Added source-span validation and a stacked base + below mark + above mark proof using กุ้.
- Added a sample-aware layout prototype that substitutes only matching Active local samples while retaining HarfBuzz advances/offsets; unmapped glyphs use the reference-font fallback.
- Added a browser report at /thai-shaping-lab and integration tests that shape the full corpus through HarfBuzz WASM.\n- Added a browser-only Turbopack alias for HarfBuzzJS's unused Node createRequire branch; server-side Node module resolution remains native.

The result is an experimental shaping spike, not a production renderer. See docs/THAI_SHAPING_SPIKE.md for decisions, licenses, test scope and remaining gaps.


## Prompt 07 — Randomized Handwriting Renderer

Implemented:
- Added a standalone renderer engine under `src/modules/renderer`, separate from the Thai Shaping Lab UI.
- Added five modes: Natural, Realistic, Clean, Random and Consistent, with explicit per-mode variation bounds and narrower scale/rotation limits for Thai marks.
- Added seeded PRNG and weighted selection using each eligible sample's `randomWeight`; Clean prefers the highest recorded quality score, then weight.
- Added eligibility checks for Active status, non-deleted records, positive weight, matching payload references, normalized stroke data and valid sample metrics.
- Added adjacent duplicate avoidance where multiple candidate variants exist; a single eligible sample remains usable.
- Added baseline and mark attachment pivot handling using sample metrics and optional `baseline`, `top`, `bottom` and `attachment` anchors. HarfBuzz advances and offsets remain unchanged; each cluster shares its baseline jitter so a mark cannot drift independently from its base.
- Added a deterministic content-derived dataset revision, render manifest (seed, dataset revision, effective config and selected sample IDs), and fallback/coverage reasons.
- Added an interactive mode/seed control and coverage report to `/thai-shaping-lab`.
- Added tests for deterministic output, weighted selection, inactive/tombstoned samples, single/no-sample cases, adjacent variants, Thai marks, raw-data immutability and dataset revision stability.

The renderer is experimental. It produces in-memory preview geometry only; this prompt does not implement persistent render projects, PNG/PDF/SVG export, word-context composition rendering or full GPOS anchor calibration. See `docs/RANDOMIZED_RENDERER.md`.


## Prompt 08 — Handwriting Studio and PNG/SVG/PDF Export

Implemented:
- Replaced the Studio placeholder with a responsive Handwriting Studio built on the Prompt 07 renderer.
- Added text entry/paste, Auto/A4/Letter/Custom paper, per-side margins, font size, line height, letter spacing, variation amount and Auto/Fixed seed controls.
- Added Unicode grapheme-aware wrapping, explicit newline preservation, fixed-page pagination and Auto continuous-height paper.
- Shaped each final line as a full string through HarfBuzz before sample substitution; the base and Thai marks retain the same cluster positioning and HarfBuzz offsets.
- Added a proportion-preserving SVG paper preview with proportional zoom and page navigation.
- Added local SVG vector export, high-resolution PNG raster export (up to 3×, capped canvas dimensions), and multipage PDF export through jsPDF + svg2pdf.js.
- SVG output uses only controlled path/rect/group geometry; user text is not interpolated into SVG markup. Sample stroke colors are constrained to hexadecimal values.
- Added fallback coverage warning and confirmation before export.
- Added a Dexie RenderProject repository; saved projects, source text, render config and deterministic manifest restore from IndexedDB on next Studio visit.
- Added tests for paper dimensions, wrapping, long text pagination, Auto page height, empty text, fixed-seed repeatability, Thai stacked marks, SVG injection resistance, RenderProject persistence and actual PDF byte generation.

See `docs/STUDIO_EXPORT.md` for rendering decisions, export behavior, dependencies and current limitations.

### Export limitations and verification

PNG and SVG export the selected page; PDF exports all pages. PDF stores glyphs as vector outlines, not selectable Unicode text. Browser download behavior and visual output still require manual verification on Android Chrome and iPadOS Safari. No upload or cloud transfer is performed.


## Prompt 09 — Optional Supabase Cloud Backup and Sync

Implemented:
- Added an optional browser Supabase client using only the Project URL and publishable key. Email magic-link connection uses PKCE; no privileged key is included in browser code.
- Added explicit opt-in consent, data disclosure, account binding, enable/disable, disconnect, cloud-only deletion, manual sync, status counts, and conflict choices in Settings.
- Kept Local IndexedDB as the working store. Outbox operations are created only while Sync is enabled; local capture, library, renderer, and Studio remain available without Supabase configuration.
- Added immutable per-operation snapshots, stable operation IDs, revision checks, exponential retry with jitter, interrupted-operation recovery, tombstones, and conflict snapshots.
- Added cross-device pull/restore for catalog, glyph samples, raw strokes, compositions, collection sessions, render projects, and font project metadata.
- Added migration for owner-scoped sync projects/entities/operations, an idempotent SECURITY INVOKER apply function, and a private Storage bucket with owner-folder policies.
- Added an SQL security contract and unit tests for opt-in queue behavior, snapshots, retry bounds, and local schema migration.

### Deployment dependency and verification boundary

No dedicated MyHandwriting Supabase project was present in the connected Supabase workspace, so no unrelated project was reused and the migration was not applied remotely. Live email Auth, two-user RLS isolation, Storage permissions, partial upload recovery, and cross-device restore still require a dedicated project and the manual matrix in docs/CLOUD_SYNC.md.

See docs/CLOUD_SYNC.md for required environment variables, setup, privacy, operations, and live verification.


## Prompt 10 — TTF/OTF Font Export Technical Spike

Implemented an isolated local research tool under `tools/font-spike/` without changing the production Font Manager route or connecting font generation to IndexedDB/Supabase.

- Added a synthetic JSON stroke fixture and FontTools builder that converts vector centerline segments into closed TrueType `glyf` contours; the generated font embeds no raster images.
- Added Unicode `cmap`, `hmtx` metrics, `GPOS mark`/`mkmk` anchors and `GSUB ss01`/`calt` test features.
- Generated a 3,156-byte synthetic TTF with 9 glyphs, 6 Unicode mappings, 31 outline contours, and SHA-256 `cfd1012a92f603681e0f20c3b4b00ce246edb6f31d0845fd56d292894f508bdf`.
- Validated the font with FontTools, HarfBuzz shaping, a Chromium browser preview and LibreOffice Writer/Web PDF export. See `docs/FONT_EXPORT_SPIKE.md` for the full matrix, limitations, compatibility boundaries and privacy recommendation.
- Added five repeatable Python unit tests and a browser preview page. The font output uses a fixed timestamp so identical inputs produce byte-for-byte identical TTF files.

Decision: **prototype GO; production TTF/OTF export NO-GO**. Current output uses synthetic data only. Font Manager remains Experimental/Disabled. No production dependencies, app routes, Supabase migrations or user data were changed.


## Prompt 11 — Backup, Import/Export Dataset and Settings

Implemented:
- Added ZIP backup with a readable manifest, database schema version, per-collection counts, file sizes and SHA-256 checksums. Export runs in a single IndexedDB read transaction for a consistent snapshot.
- Backups include glyph catalog, sample metadata, raw stroke payloads, compositions, collection sessions, Studio projects, Font project metadata and the current theme preference.
- Excluded Supabase auth sessions/tokens, SyncOutbox, SyncConflicts, sync metadata, exported PNG/SVG/PDF files and other transient state.
- Added archive validation for malformed ZIP/JSON, unsafe or undeclared paths, unsupported ZIP features, 100 MiB size limits, CRC-32/SHA-256 mismatches, schema/count mismatch, duplicate IDs/code points, missing references and incomplete/orphaned stroke payloads.
- Added an inspect/preview/confirm import flow with Skip existing, Duplicate as new and Replace matching policies. Duplicate imports remap IDs and linked references; catalog Unicode code points remain unique.
- All imported records are applied in one IndexedDB read/write transaction. Any write error rolls back records already written in that transaction.
- Added local dataset counts and browser storage estimate; unsupported storage estimate APIs show Unavailable.
- Added Delete Local Data as a separate destructive action. It clears IndexedDB tables and local Sync metadata but does not delete Cloud data or sign the user out. Delete Cloud Data remains a separate, confirmed action in Cloud Sync Settings.
- Added a language availability disclosure: the interface remains English; Thai translation is not implemented yet.

Files: `src/modules/backup/backup-service.ts`, `src/components/settings/backup-settings.tsx`, `src/app/(workspace)/settings/page.tsx`, `tests/unit/backup.test.ts`, `docs/BACKUP_AND_RESTORE.md`.

The test suite covers archive/manifest export, malformed archives, SHA-256 mismatch, missing stroke payload, duplicate conflict policies, explicit replacement and IndexedDB transaction rollback. Browser download behavior and storage estimates still require manual testing on Android Chrome and iPadOS Safari.

## Prompt 12 — Final QA, Accessibility and Release Readiness

Completed repository QA against `prompts/12_RELEASE_QA.md` and added `docs/RELEASE_QA_REPORT.md`.

Fixed during QA:
- Recovered the shared application stylesheet that had been overwritten by later feature-only CSS, then merged it with Glyph Library, Thai Shaping Lab, renderer, Studio, Cloud Sync and Backup styles.
- Added a stylesheet integrity regression test for Tailwind import, theme tokens, major workspace selectors, responsive breakpoints and reduced-motion support.
- Corrected the root document language to English to match the implemented UI.
- Added modal focus trapping, Escape handling and focus restoration to the shared Dialog.
- Corrected shell and Settings labels to describe the Local-first architecture and optional Cloud Sync accurately.

Latest GitHub Actions run for the reviewed code commit `fb1e4c3a3a4ec944f9b139b5b147b7e7dcb320fb` passed dependency installation, ESLint, TypeScript typecheck, unit tests and production build.

Release decision: **NOT READY for production**. Manual Android Chrome/iPadOS Safari testing, screen-reader/contrast audit, keyboard alternative for the drawing canvas, E2E coverage, offline/Service Worker strategy, committed dependency lockfile, full dependency/license audit and large-dataset performance profiling remain outstanding. Live Supabase RLS/Storage integration also remains blocked until a dedicated project is configured and tested. TTF/OTF stays Experimental/Disabled.

See `docs/RELEASE_QA_REPORT.md` for the complete pass/partial/blocked matrix, changed files, deployment instructions and release blockers.
