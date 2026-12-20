# Glyph Library and Coverage Analyzer

## Data source

The Library reads `glyphCatalog`, `glyphSamples`, `strokePayloads` and `compositionSamples` from the existing IndexedDB database. It does not create demo glyphs, sample counts or composition records.

A glyph catalog record has no independent custom-label field in the current domain model. Search therefore uses the stored character, code point, script, category and mark class; the visible descriptor is derived from script/category metadata. Coverage is calculated only across entries already present in the user's catalog. Without a target inventory of all expected characters, a missing catalog entry cannot be identified as a missing glyph.

## Coverage rules

- Only samples with `status = active` and `deletedAt = null` count as active glyph coverage.
- Draft, review, inactive and deleted samples are not active coverage.
- Random-pool eligibility requires an active, non-deleted sample with `randomWeight > 0`.
- A glyph with zero active samples is Missing.
- A glyph with at least one active sample but fewer than the configured threshold is Low.
- A glyph at or above the configured threshold is Adequate.
- The initial adequate threshold is 5 samples per glyph and can be changed in the UI. It is a working default, not a quality standard.

## Metadata editing and deletion

Users can edit sample status, random weight, normalized baseline, advance width and anchor coordinates. Anchor data is JSON and each x/y coordinate must be within 0..1. Adding a sample to the random pool sets it Active and ensures its weight is positive; removing it sets the sample Inactive.

Soft delete requires confirmation and writes the sample tombstone through the existing repository. Its raw stroke payload is retained. A deleted sample cannot be edited or counted as active coverage.

## Variants

Each sample preview uses its stored normalized points and original canvas dimensions. Variants are placed in equal-sized preview frames with proportional fitting. The Library does not smooth, transform or rewrite the raw stroke data.

## Composition and word coverage

Composition records are summarized separately from the single-glyph catalog. The current product model has no target-word catalog or target list, so the UI can report unique active texts and active composition sample counts, but cannot truthfully calculate missing-word coverage.

## Large datasets

The UI renders up to 48 catalog entries per page. Filtering and coverage summaries operate on the records loaded from local IndexedDB. The page does not yet use a cursor-based database query or virtual scrolling.
