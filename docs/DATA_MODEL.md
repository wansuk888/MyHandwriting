# Data Model — MyHandwriting

## 1. Modeling Principles

- ใช้ UUID สำหรับ entity IDs และเก็บ ID เดิมข้าม Local/Cloud
- แยก Glyph catalog (อักขระที่ระบบรู้จัก) ออกจาก Glyph sample (ลายมือที่ผู้ใช้เขียน)
- แยก raw strokes ออกจาก processed geometry
- เก็บข้อความต้นฉบับและ normalized lookup text แยกกัน
- รองรับ versioning และ soft delete/tombstone
- Cloud records ต้องมี owner ID; local records เก็บ installation/profile ID ตามความจำเป็น

## 2. Core Entities

### GlyphCatalog

| Field | Type | Notes |
|---|---|---|
| id | string/UUID | stable ID |
| codePoint | string | เช่น U+0E01 |
| character | string | character representation |
| script | enum | thai/latin/common |
| category | enum | consonant/vowel/tone/digit/punctuation/symbol |
| markClass | enum/null | base/above/below/preBase/postBase/spacing |
| defaultAdvance | number/null | initial layout hint |
| createdAt | ISO datetime | |

### GlyphSample

| Field | Type | Notes |
|---|---|---|
| id | UUID | stable ID |
| glyphId | UUID | FK to GlyphCatalog |
| sampleType | enum | glyph/grapheme/word-context |
| sourceText | string | สิ่งที่ผู้ใช้ตั้งใจเขียน |
| status | enum | draft/active/review/inactive/deleted |
| qualityScore | number/null | 0..1; optional manual/automated score |
| randomWeight | number | default 1 |
| baseline | number | normalized baseline |
| advanceWidth | number | normalized advance |
| anchors | JSON | top/bottom/mark anchors etc. |
| boundingBox | JSON | x/y/w/h |
| strokePayloadId | UUID | link to stroke payload |
| createdAt/updatedAt | ISO datetime | |
| revision | integer | increment per edit |

### StrokePayload

| Field | Type | Notes |
|---|---|---|
| id | UUID | |
| sampleId | UUID | owning sample |
| coordinateSpace | enum | normalized-v1 |
| canvasWidth/Height | number | capture size |
| pressureSupported | boolean | true only if supplied by device |
| pointerTypes | string[] | pen/touch/mouse |
| strokes | JSON/Binary | ordered points |
| rawChecksum | string | integrity/dedup aid |
| createdAt | ISO datetime | |

Point schema:

```json
{
  "x": 0.42,
  "y": 0.67,
  "t": 184,
  "p": 0.58,
  "tiltX": 0,
  "tiltY": 0
}
```

Optional fields may be omitted. Never invent pressure if unsupported.

### CompositionSample

ใช้เก็บ grapheme cluster หรือคำที่ผู้ใช้เขียนเป็นหน่วยเดียว เพื่อรักษารูปแบบการเชื่อม/การเขียนตามบริบท

Fields: `id`, `text`, `normalizedText`, `script`, `sampleIds[]`, `strokePayloadId`, `contextType`, `status`, `qualityScore`, `createdAt`, `revision`

### CollectionSession

Fields: `id`, `startedAt`, `endedAt`, `script`, `targetSetId`, `targetCount`, `savedCount`, `deviceInfo` (minimal; no fingerprinting), `notes`

### RenderProject

Fields: `id`, `title`, `sourceText`, `renderConfig`, `seed`, `datasetRevision`, `renderManifest`, `createdAt`, `updatedAt`

### FontProject

Fields: `id`, `name`, `familyName`, `styleName`, `glyphCoverage`, `buildStatus`, `buildVersion`, `exportedFiles[]`, `createdAt`, `updatedAt`

### SyncOutbox

Fields: `id`, `operationId`, `entityType`, `entityId`, `operation`, `payloadRef`, `baseRevision`, `createdAt`, `retryCount`, `nextAttemptAt`, `status`, `lastErrorCode`

ห้ามเก็บข้อมูลส่วนตัว/ข้อความลายมือเต็มใน log ของ SyncOutbox; ใช้ reference ไปยัง local payload

## 3. Suggested Local IndexedDB Stores

- `glyphCatalog`: primary key `id`, unique index `codePoint`
- `glyphSamples`: primary key `id`, indexes `glyphId`, `status`, `createdAt`, `revision`
- `strokePayloads`: primary key `id`, unique index `sampleId`
- `compositionSamples`: primary key `id`, indexes `normalizedText`, `status`, `script`
- `collectionSessions`: primary key `id`, index `startedAt`
- `renderProjects`: primary key `id`, index `updatedAt`
- `fontProjects`: primary key `id`, index `updatedAt`
- `exportJobs`: primary key `id`, index `createdAt`, `status`
- `syncOutbox`: primary key `id`, unique index `operationId`, compound index `[status+nextAttemptAt]`
- `syncMetadata`: key/value records for last sync, device installation ID and schema version

## 4. Cloud Tables (Supabase PostgreSQL)

Suggested tables:

- `profiles` — account metadata
- `glyph_catalog` — optional shared catalog reference or versioned catalog metadata
- `glyph_samples` — owner-scoped sample metadata
- `composition_samples` — owner-scoped contexts
- `collection_sessions` — optional sync of session metadata
- `render_projects` — optional user projects
- `font_projects` — project metadata
- `sync_operations` — optional audit/idempotency registry

Stroke payloads should be stored in a private Storage bucket (for example `handwriting-private`) with path:

`{owner_id}/{project_id}/{sample_id}/{revision}.json`

If payload size is small and querying is not needed, avoid duplicating large stroke JSON into Postgres. Keep Storage metadata in a database row.

## 5. Relationship Outline

```mermaid
erDiagram
  GLYPH_CATALOG ||--o{ GLYPH_SAMPLES : has
  GLYPH_SAMPLES ||--|| STROKE_PAYLOADS : stores
  COMPOSITION_SAMPLES }o--o{ GLYPH_SAMPLES : references
  COLLECTION_SESSIONS ||--o{ GLYPH_SAMPLES : creates
  RENDER_PROJECTS }o--o{ GLYPH_SAMPLES : uses
  FONT_PROJECTS }o--o{ GLYPH_SAMPLES : builds_from
```

## 6. Data Lifecycle

- Draft: ยังแก้ไขได้ ไม่รวมใน random pool
- Active: ผ่านการตรวจและใช้สุ่มได้
- Review: ต้องให้ผู้ใช้ตรวจ quality/label/anchors
- Inactive: เก็บไว้แต่ไม่สุ่ม
- Deleted: soft delete/tombstone เพื่อ Sync การลบ
- Purged: ลบถาวรหลัง retention/confirmation policy

## 7. Implemented Import/Export Backup Format

The application currently writes a ZIP archive with `manifest.json` and these files:

```text
myhandwriting-backup/
  manifest.json
  data/glyph-catalog.json
  data/glyph-samples.json
  data/stroke-payloads.json
  data/composition-samples.json
  data/collection-sessions.json
  data/render-projects.json
  data/font-projects.json
  settings/preferences.json
```

The manifest contains `formatVersion`, `schemaVersion`, `appVersion`, `exportedAt`, `sampleCount` via per-collection counts, `checksumAlgorithm: SHA-256`, and each data file's path, byte size and SHA-256 digest.

Current archive format uses ZIP stored entries (no compression), a 100 MiB limit, and a strict allowlist. Each ZIP entry also has its CRC-32 integrity field. Import validates the archive, hashes, JSON, schema version, record IDs, Unicode catalog uniqueness, foreign-key references and raw stroke payload completeness before opening a single IndexedDB write transaction.

The app's backup does not include authentication sessions, secrets, Supabase SyncOutbox/SyncConflicts/sync metadata, or exported PNG/SVG/PDF files. Theme preference is included. App language preference is not available yet because Thai UI translation is not implemented.

Import supports `skip-existing`, `duplicate-as-new` and explicit-confirmation `replace`. Duplicate-as-new remaps sample, composition, payload and project IDs, plus known linked references. Catalog records retain Unicode code-point uniqueness. Any write failure rolls back the entire import transaction. See `docs/BACKUP_AND_RESTORE.md` for the complete contract and current format limitations.

Import must not silently overwrite IDs; replacement always requires explicit user confirmation.
