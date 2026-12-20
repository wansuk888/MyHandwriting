# TTF/OTF Font Export Technical Spike — Prompt 10

**Status: prototype GO; production font export NO-GO.**  
**Scope:** isolated, local Python research tool. No production UI or cloud integration was added.

## Executive result

A small synthetic dataset can be compiled into a reopenable TrueType font with actual vector `glyf` outlines, Unicode `cmap`, horizontal metrics, GPOS mark attachment/mark-to-mark positioning, and GSUB stylistic/contextual alternates. No raster image is embedded. The sample is generated entirely from synthetic test data; it contains **no real user handwriting**.

The build produced:

| Measurement | Result |
|---|---:|
| Output | `tools/font-spike/output/myhandwriting-spike.ttf` |
| File size | 3,156 bytes |
| Glyph count | 9 (including `.notdef` and `space`) |
| Unicode mappings | 6 (including space) |
| Glyphs with contours | 8 |
| Total outline contours | 31 |
| GSUB features | `ss01`, `calt` |
| GPOS features | `mark`, `mkmk` |
| Build library | FontTools 4.63.0 |
| SHA-256 | `cfd1012a92f603681e0f20c3b4b00ce246edb6f31d0845fd56d292894f508bdf` |

## What works

1. **Vector outlines:** source strokes are converted into closed polygon contours in a TrueType `glyf` table. The resulting file reopens with FontTools and is recognized by Fontconfig as `MyHandwriting Spike Demo` / `Regular`.
2. **Metrics and cmap:** glyph names, Unicode mappings, advance widths and left side bearings are built. Test marks use zero advance width; the base glyph advances normally. These values come from explicit dataset metadata rather than a production calibration algorithm.
3. **Thai anchors:** mark glyphs can carry an attachment anchor and base glyphs can carry corresponding attachment anchors. The sample includes a top mark and mark-to-mark stacking. The HarfBuzz 10.2.0 test shaped `กิ่`; the base glyph had advance `(680, 0)`, while the two marks had zero advance and non-zero offsets `(-456, 767)` and `(-456, 918)`. Disabling `mark`/`mkmk` produced zero mark offsets in this test. This demonstrates the mechanism, not correct positioning for all Thai characters or handwriting styles.
4. **GSUB alternates:** the synthetic test has `ss01` for a stylistic variant and `calt` for a contextual `A`-before-`B` substitution. HarfBuzz returned `latin_a_alt` for `ss01` and `latin_a_context_alt` for `calt`.
5. **Browser/office verification:** Chromium 144.0.7559.96 loaded the deterministic TTF in a browser preview; the preview showed the default glyph, `ss01` alternate, `calt` contextual alternate, and Thai marks visually stacked. LibreOffice 25.2.3.2 Writer/Web converted an HTML specimen using the font to PDF; `pdffonts` confirmed an embedded TrueType font. These checks cover one Chromium build and LibreOffice only; they do not establish compatibility with Android Chrome, iPadOS Safari, Microsoft Word, or other office applications.
6. **Automated structural tests:** unit tests cover valid build/reopen, `cmap`, metrics, table tags, contour presence, deterministic output, invalid normalized coordinates and unknown substitution names.

## What does not work / known limitations

- This builder only emits TTF with quadratic `glyf` outlines. OTF/CFF generation was not implemented or tested.
- Each centerline segment becomes a separate tapered capsule polygon. Contours can overlap; there is no boolean union, curve fitting, robust self-intersection correction, optimized point reduction, or sophisticated join/cap model. Pressure is an optional per-point width multiplier, not a calibrated pen model.
- Baseline, advance width, side bearings, glyph width and mark anchors are supplied manually. No algorithm yet derives consistent metrics from different capture sizes or real sample variants.
- GPOS coverage is limited to supplied `mark` and `mkmk` anchors. Full Thai vowel/tone combinations, below marks, pre-base vowels, mark classes, script/language systems, fallback shaping, and dense-stack collisions are not validated.
- GSUB is a simple fixed substitution table, not per-occurrence randomization. `ss01`/`calt` support depends on font engine and application settings; a font cannot promise that every target application exposes or automatically activates every feature.
- Only six Unicode mappings exist in the demo. No complete Thai/Latin/number/punctuation catalog is included.
- No large-dataset performance, memory, output-size, or build-time benchmark has been run. A 3.1 KB synthetic font is not representative of a production font.
- FontForge was reviewed as an alternative but is not installed in the execution environment; no FontForge build was run.

## Test matrix

| Test | Result | Evidence / boundary |
|---|---|---|
| FontTools build + reopen | PASS | TTF tables, glyph count, outlines and cmap verified |
| Unicode `cmap` + hmtx metrics | PASS | Synthetic Thai/Latin code points and mark metrics asserted |
| GPOS mark + mkmk | PASS (spike) | HarfBuzz shaping of `กิ่` returned non-zero offsets; not full corpus |
| GSUB `ss01` | PASS (spike) | HarfBuzz selected `latin_a_alt` |
| GSUB `calt` | PASS (spike) | HarfBuzz selected `latin_a_context_alt` for `AB` |
| Browser preview | PASS (one environment) | Chromium 144 headless; inline local TTF; visual screenshot inspected |
| Office export | PASS (one environment) | LibreOffice Writer/Web -> PDF; embedded TTF confirmed by `pdffonts` |
| FontForge | NOT RUN | Not installed; only license/documentation review |
| Android Chrome / iPadOS Safari | NOT RUN | Physical/mobile compatibility remains unverified |
| Microsoft Word | NOT RUN | Feature controls/support not verified |
| Full Thai corpus and visual review | NOT RUN | Demo covers one base plus two top marks only |
| Production dataset / private strokes | NOT RUN | Synthetic fixture only; no user records accessed |

## Tooling and license assessment

- **FontTools:** selected for the spike because its Python APIs can build and inspect TrueType/OpenType tables and its `feaLib` can compile feature rules. FontTools is MIT-licensed and requires Python 3.11+. The reproducible local run used 4.63.0; upstream 4.69.1 was released on 2026-11-25 but was not executed in this environment.
- **FontForge:** a possible interactive/CLI alternative with Python scripting, but its executable was not installed here. Its distribution is GPL-3.0-or-later (with components carrying their own licenses); review licensing and deployment implications before bundling it.
- **OpenType:** `GSUB` selects/replaces glyphs; `GPOS` positions glyphs, including mark-to-base and mark-to-mark. CSS exposes low-level feature tags through `font-feature-settings`, but app-level UI and default activation differ.

## Privacy and architecture recommendation

Keep the font builder as a separate `FontBuildAdapter`, with a typed export DTO generated from an explicitly selected local dataset revision. The adapter should consume only the samples the user chooses, run locally (for example, in a local Python helper or a separately evaluated WASM/Pyodide worker), and return a local downloadable artifact plus a manifest. Never route raw strokes through Supabase or a remote build API as part of font export. Require a preview/coverage review before generating a font, record build options and source sample IDs locally, and support cancellation and cleanup of temporary files.

The current application should not call this prototype from the UI. Keep Font Manager's TTF/OTF action disabled/experimental until outline geometry, metric calibration, Thai anchor corpus, output formats, mobile/browser/office compatibility, privacy handling, resource use, and failure recovery have passed release gates.

## Effort remaining

- **High:** production centerline-to-outline engine, contour union/validation, cross-device metrics calibration, full Thai mark-anchor and shaping corpus.
- **High:** local-only build runtime decision and performance evaluation for a production-sized dataset.
- **Medium:** broaden GSUB/GPOS rule authoring, glyph coverage reporting, `cmap` validation, OTF/CFF support decision.
- **Medium:** compatibility matrix across target browsers and office/font applications, including user-selectable feature activation.
- **Medium:** UI workflow, build progress/cancellation, error recovery, artifact provenance and local privacy controls.

## Reproduction

From `tools/font-spike/`:

```bash
python -m pip install -r requirements.txt
python build_font.py synthetic-dataset.json output/myhandwriting-spike.ttf
python -m unittest discover -s tests -v
```

For a visual browser test, serve the directory locally and open `preview.html`. The bundled TTF and fixture are synthetic research artifacts only.

## References

- FontTools documentation: https://fonttools.readthedocs.io/en/latest/
- FontTools release notes: https://github.com/fonttools/fonttools/blob/main/NEWS.rst
- FontForge Python scripting: https://fontforge.org/docs/scripting/python.html
- FontForge license: https://github.com/fontforge/fontforge/blob/master/LICENSE
- OpenType specification: https://learn.microsoft.com/en-us/typography/opentype/spec/
- CSS OpenType feature settings: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/font-feature-settings
