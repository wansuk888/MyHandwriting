# Randomized Handwriting Renderer — Prompt 07

## Scope

The renderer is a pure in-memory engine in `src/modules/renderer`. It accepts a `ThaiShapingResult`, a local renderer dataset and a mode/seed configuration. It does not depend on React and does not save generated strokes.

## Sample eligibility

A sample can be selected only when all of the following are true:

- Its catalog character matches the unambiguous `sourceCharacter` supplied by the shaping adapter.
- `status === "active"`, `deletedAt === null`, and `randomWeight > 0`.
- The stroke payload exists and its sample/payload IDs match the sample record.
- The payload uses `normalized-v1`, has valid positive canvas dimensions and contains non-empty normalized strokes.
- The sample has a usable bounding box, baseline and advance metric.

Draft, review, inactive, deleted, missing-payload and invalid samples are not silently repaired or used. Their glyphs stay on the reference-font path, with a coverage reason.

## Modes and bounded variation

The mode profiles are fixed in code so the same config cannot accidentally request unsafe geometric limits.

| Mode | Scale variation | Rotation | Baseline jitter | Spacing jitter |
| --- | ---: | ---: | ---: | ---: |
| Natural | ±1.4% | ±0.8° | ±0.0035 em | ±0.005 em |
| Realistic | ±2.5% | ±1.4° | ±0.006 em | ±0.009 em |
| Clean | 0% | 0° | 0 em | 0 em |
| Random | ±4% | ±2° | ±0.01 em | ±0.016 em |
| Consistent | ±0.9% | ±0.35° | 0 em | 0 em |

Above/below marks use tighter scale and rotation limits than base glyphs. All glyphs sharing a HarfBuzz cluster receive the same baseline and spacing adjustment, so the base and its Thai marks cannot be jittered apart. Spacing jitter affects rendered cluster origins only; HarfBuzz advances and offsets are not edited.

## Sample metrics and anchors

For base glyphs with a positive shaped advance, `sample.advanceWidth` is used to fit the horizontal sample geometry into the shaped advance without changing that advance value.

The vertical local origin uses the saved `sample.baseline`, or an explicit `baseline` anchor when present. Mark samples may define:
- `bottom` or `attachment` for an above-mark sample;
- `top` or `attachment` for a below-mark sample.

Anchor coordinates are normalized 0–1, as stored by Glyph Library. They select the local sample pivot; the shaped glyph's HarfBuzz offset remains authoritative. This is a conservative sample-pivot mechanism, not full OpenType GPOS mark-anchor calibration. No additional per-mark random translation is applied.

## Determinism and manifest

The PRNG is seeded from an unsigned 32-bit integer. Candidate lists are sorted by sample ID before selection. The dataset revision is a deterministic 32-bit content fingerprint over the local glyph catalog, sample metadata and stroke payloads. The manifest records:

- seed;
- dataset revision;
- effective mode and variation bounds;
- unique selected sample IDs in first-use order.

The manifest intentionally omits a wall-clock `generatedAt` value so repeating the same seed, dataset revision and config yields the same manifest and output. The content fingerprint is for reproducibility/change detection, not a cryptographic integrity guarantee.

Adjacent duplicate sample IDs are avoided when at least two candidates are available. A single eligible sample is reused without throwing. Consistent mode chooses a stable preferred variant per character, using an alternate only when needed to avoid an immediately repeated variant.

## Fallback and coverage

Every shaped glyph receives a coverage entry. Fallback reasons include ambiguous source mapping, no sample, no eligible sample and unavailable reference extents. The UI continues to draw the reference font outline for fallback glyphs, rather than fabricating handwriting.

## Tests

`tests/unit/randomized-renderer.test.ts` covers deterministic output/manifest, weighted selection, inactive and tombstoned samples, one/no-sample behavior, adjacent duplicate avoidance, stacked Thai base/above/below marks, raw record immutability, dataset revision stability and Clean-mode selection.

## Known limitations

- The renderer uses unambiguous source-character mappings only. It does not guess a one-to-one mapping for ligatures or ambiguous HarfBuzz clusters.
- Mark anchors are user-provided local pivots. Full reference-font GPOS anchor extraction/calibration is not implemented.
- Word-context/composition samples are not selected by this engine.
- This is an experimental SVG preview renderer. It does not implement saved RenderProject workflows or file export.
- Physical visual review on Android, iPadOS Safari and desktop is still required before production use.
