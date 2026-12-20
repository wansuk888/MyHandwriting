# Local Database

## Runtime

The local database is IndexedDB accessed through Dexie. React components must not call IndexedDB directly; application code should use repository interfaces under src/modules/storage/repositories.

The database is named myhandwriting-local. It is browser-profile-local and is not uploaded to Vercel or Supabase. Cloud sync remains out of scope for Prompt 03.

## Stores and indexes

| Store | Primary key | Secondary indexes | Reason |
|---|---|---|---|
| glyphCatalog | id | unique codePoint, script, category | Stable glyph identity, prevent duplicate Unicode catalog entries, filter by script/category |
| glyphSamples | id | glyphId, status, createdAt, updatedAt, revision, [glyphId+status], [status+updatedAt] | Find samples for a glyph, filter eligible states, sort recent changes, and prepare ordered dataset queries |
| strokePayloads | id | unique sampleId, createdAt | One current raw stroke payload per sample and direct retrieval by owner |
| compositionSamples | id | normalizedText, status, script, createdAt, revision | Search normalized text and filter language/status |
| collectionSessions | id | startedAt, script | Session history and script filtering |
| renderProjects | id | updatedAt | Recently edited projects |
| fontProjects | id | updatedAt | Recently edited font projects |
| exportJobs | id | createdAt, status | Export history and queued work |
| syncOutbox | id | unique operationId, entityType, entityId, status, [status+nextAttemptAt] | Idempotency, entity lookup, and due-operation scheduling |
| syncMetadata | key | — | Small local key/value metadata such as schema and sync checkpoints |

## Schema versions

- Version 1 establishes the stores and stable identifiers.
- Version 2 adds sample update-time indexes and compound indexes for glyph/status and status/update-time lookups. Its upgrade handler backfills updatedAt from createdAt and initializes deletedAt for existing samples.
- Future incompatible changes must add a new Dexie version and an explicit upgrade handler. Never rewrite an existing version definition after users may have opened the database.

## Persistence rules

- IDs are UUIDs and must be reused when records are later synchronized.
- GlyphSample.sourceText remains the original user input. Normalized text belongs in a separate lookup field on composition records.
- Raw stroke points are stored in StrokePayload. Processed geometry must be stored separately and must not overwrite raw points.
- GlyphSample metadata and its StrokePayload are written in one read/write transaction.
- A sample delete first marks the sample as deleted and records deletedAt; the raw payload remains available until an explicit purge.
- Payload deletion routes through the owning sample's tombstone. Physical purge is only available through GlyphSampleRepository.purgeDeleted.
- Pressure is stored only when the device reports pressure support and a point contains a supplied pressure value.
- Do not log stroke payloads or user handwriting text.

## Repository operations

- DexieGlyphCatalogRepository implements catalog create/read/update/delete. Catalog deletion is rejected while samples still reference the glyph.
- DexieGlyphSampleRepository creates metadata and strokes atomically, reads linked sample data, updates revisions, soft-deletes, and purges tombstoned records.
- DexieStrokePayloadRepository creates and updates payloads while atomically updating the owning sample reference/revision. Its delete operation soft-deletes the owning sample.

## Tests

The local database tests use fake-indexeddb to exercise repository behavior in Node:
- CRUD and sample/payload relationships
- Atomic rollback when payload insertion fails
- Persistence after closing and reopening the database
- Version 1 to version 2 migration
