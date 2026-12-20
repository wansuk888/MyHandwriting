# Backup, Import and Settings — Prompt 11

## Implementation status

The local ZIP backup and transactional restore workflow is implemented. It uses the existing IndexedDB schema (currently version 3); no database migration or new runtime dependency was required.

## Backup contents

The app creates an uncompressed ZIP archive using the standard ZIP "stored" method. The archive is valid ZIP and may be opened by common archive tools. Entries are:

```text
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

The manifest includes backup format version, IndexedDB schema version, app version, export timestamp, record counts, and SHA-256 checksums plus byte sizes for every data file. The manifest can be read separately from the data files without running an import.

Included records preserve active, draft, review, inactive and soft-deleted data. The backup includes raw stroke payloads so that restored samples remain editable.

Not included:
- Supabase authentication sessions, access/refresh tokens, or credentials.
- SyncOutbox operations, SyncConflicts, sync metadata, retry state and account binding.
- Exported PNG, SVG, PDF and font output files.
- Browser cache and transient UI state.

The backup includes the current theme preference. There is no app-language preference to export yet because the interface has not been translated; Settings reports English as the current language and does not pretend that Thai translation is available.

## Archive and import safety

- Maximum archive/file size: 100 MiB.
- The importer accepts the app's stored (uncompressed) ZIP entries and rejects encryption, compressed/deflated entries, multi-disk ZIP, ZIP64 and unknown paths.
- Paths are matched against an explicit allowlist; traversal paths, duplicate names and undeclared files are rejected.
- ZIP CRC-32 is checked on every entry. SHA-256 from the manifest is verified before JSON is parsed.
- Invalid UTF-8/JSON, missing files, schema-version mismatches, manifest count mismatches, duplicate IDs/code points, missing glyph references, missing/partial stroke payloads, orphaned payloads and invalid stroke coordinates are rejected before any write.
- The export reads all dataset tables in one read transaction, producing a consistent local snapshot.
- Import follows inspect -> validate -> preview -> explicit confirmation -> one IndexedDB read/write transaction. A transaction error rolls back writes to every included table.
- Local import never performs Supabase upload. If Cloud Sync is enabled, newly imported records are not automatically inserted into SyncOutbox; they remain local until a future explicit reconciliation policy is designed.

## Conflict policies

**Skip existing records** preserves records with matching IDs. A catalog record with an already-present Unicode code point is reused so new samples can reference the existing unique catalog row.

**Duplicate as new** creates new IDs for samples, compositions, sessions and projects, and remaps linked stroke payloads and known sample/glyph references. Glyph catalog code points are unique, so an existing code point is reused rather than duplicated.

**Replace matching records** replaces records with matching IDs. For glyph catalog entries, a matching code point may be used as the replacement target while retaining the existing catalog ID. Replaced sample/composition stroke payloads are replaced in the same transaction. The UI requires explicit confirmation and displays a warning.

A conflicting glyph ID that cannot be mapped unambiguously to its code point blocks the import rather than silently attaching samples to the wrong character.

## Settings and privacy actions

- Appearance remains controlled by the existing System / Light / Dark theme setting.
- Browser Storage API estimate is displayed when supported; browsers that do not expose an estimate show "Unavailable".
- Local dataset counts are displayed for the seven backed-up data collections.
- Delete Local Data clears every IndexedDB table in one transaction. It does not delete Cloud data, does not sign out of Supabase, and leaves the appearance preference in browser local storage. It clears local Sync metadata/outbox, so Sync is paused on that device.
- Delete Cloud Data remains a separate action inside Cloud Sync Settings. It requires its own confirmation and does not clear local IndexedDB records.
- The current UI language is English. Thai translation remains unimplemented and is stated as such.

## Files and tests

Core service: `src/modules/backup/backup-service.ts`  
Settings UI: `src/components/settings/backup-settings.tsx`  
Settings route: `src/app/(workspace)/settings/page.tsx`  
Tests: `tests/unit/backup.test.ts`

The automated test file covers ZIP export and manifest, malformed archive, SHA-256 mismatch, missing payload, duplicate-ID conflict policies, replace policy, and transaction rollback. Browser-specific download and storage estimate behavior still require manual verification on Android Chrome and iPadOS Safari.
