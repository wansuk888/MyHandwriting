# Unicode and Thai Shaping Technical Spike

## Decision summary

- **Shaping engine:** `harfbuzzjs@1.6.4`, the JavaScript/WASM HarfBuzz wrapper. Its npm package declares the MIT license. The POC uses its browser ESM entry point and a local TrueType font file.
- **Reference shaping font:** Noto Sans Thai Regular, sourced from the Expo Google Fonts package at version `0.4.2`. The font is copyright 2022 The Noto Project Authors and licensed under SIL Open Font License 1.1. The OFL file is stored next to the local font asset.
- **Grapheme segmentation:** native `Intl.Segmenter("th", { granularity: "grapheme" })` when present; `unicode-segmenter@0.17.3` is the UAX #29 Unicode 17.0.0 fallback. The package declares MIT.
- **Original and lookup text:** shaping receives the exact original string. An NFC-normalized copy is retained separately for lookup and comparison; normalization does not overwrite the source text.

## Bundler compatibility\n\nHarfBuzzJS includes a Node.js-only dynamic import of the built-in `module` package. Next.js 16.5 Turbopack resolves that import while building the browser bundle, even though the Node branch is unused there. The project aliases `module` to a browser-only shim for the browser target; server builds continue to use the native Node.js module. The shim throws if the Node-only branch is ever unexpectedly reached in a browser.\n\n## Architecture

```text
Original Unicode string
  ├─ Intl.Segmenter / unicode-segmenter -> extended grapheme clusters
  ├─ NFC copy -> lookup key only
  └─ HarfBuzz WASM + local Noto Sans Thai TTF
       └─ GID + UTF-16 cluster offset + x/y advance + x/y offset
             └─ source-span map
                   └─ sample-aware placement prototype
```

The buffer receives one Unicode code point at a time with its UTF-16 source offset as the initial cluster value. HarfBuzz shapes with script `Thai`, language `th`, left-to-right direction and monotone-grapheme cluster level. For each output glyph the adapter records the glyph ID, GDEF class, cluster, best-effort source character, advances, offsets, reference outline and glyph extents.

The renderer prototype positions each output glyph using the shaped pen position plus its HarfBuzz offset, then advances the pen using the HarfBuzz advance. If a matching Active local sample exists, its raw strokes are fitted to the reference glyph extents. The placement does not add arbitrary independent mark offsets. When no unambiguous sample mapping exists, the reference outline is shown instead.

## Test corpus and results

The lab route `/thai-shaping-lab` shapes the full corpus defined in `src/modules/text/thai-test-corpus.ts`:

`กา เก แก โก ใจ ไฟ กิ กี กึ กื กุ กู ก่า ก้า ก๊า ก๋า น้ำ เก่ง เสื้อ ผู้ใหญ่ สวัสดี กรุงเทพฯ`

Automated integration tests load the bundled local TTF through HarfBuzz WASM and assert for every corpus entry that:
- at least one glyph is produced;
- the cluster values resolve to UTF-16 source boundaries and non-empty source spans;
- advances and offsets are finite;
- total horizontal advance is positive.

The additional stacked-mark proof uses `กุ้` (base + below mark + above tone mark) and verifies that all three source characters can be mapped from the shaped glyph run. The test suite also verifies that sample replacement retains the shaped x/y offsets and advances, and that normalized sample points are mapped to reference glyph extents.

For live glyph IDs, clusters, per-glyph metrics, source mapping and the rendered preview, open `/thai-shaping-lab` in the deployed app. The route reports which glyphs are replaced by real Active samples from the current browser and which use the reference-font fallback. No fabricated samples are added.

## License and attribution

- **HarfBuzz / harfbuzzjs:** MIT. The wrapper version is pinned to `1.6.4`; its license text is in `docs/licenses/HARFBUZZJS-MIT.txt`.
- **unicode-segmenter:** MIT, version `0.17.3`; license text is in `docs/licenses/UNICODE-SEGMENTER-MIT.txt`.
- **Noto Sans Thai Regular:** Copyright 2022 The Noto Project Authors; SIL Open Font License 1.1. The font and license are bundled in `public/fonts/`. The reserved family naming conditions of OFL remain applicable to modified fonts.

## Known gaps

- A HarfBuzz cluster is a source-text span, not a guarantee of a one-to-one Unicode-code-point-to-glyph relationship. After substitutions and mark reordering, some output glyphs cannot be mapped unambiguously to a single source character. Such glyphs must stay on the reference fallback path until mapping rules are validated for more fonts and text.
- Sample substitution currently uses source-character identity when the mapping is unambiguous. It is an experimental per-glyph proof, not a complete mark-attachment engine or a production renderer.
- The prototype fits sample strokes to reference glyph extents. It does not yet calibrate anchors against user data, handle variable-font axis selection, fallback font runs, font-size/layout constraints or every OpenType feature.
- The route is browser-based; automated CI exercises the WASM shaping adapter in Node and the page build, but does not replace visual inspection on Android, iPadOS Safari and desktop browsers.
- The visual corpus is available as a live report in the lab route. A cross-device screenshot pack has not been captured as part of this automated spike.

## Recommendation

**GO for Prompt 07 as an experimental renderer prototype**, provided that reference-font fallback is retained whenever a shaped glyph cannot be mapped to a local sample unambiguously. Do not enable production export or claim full Thai shaping coverage yet. A later release gate should include human visual review of the full corpus on Chromium desktop/mobile and Safari iPadOS, plus anchor calibration against real handwriting samples.
