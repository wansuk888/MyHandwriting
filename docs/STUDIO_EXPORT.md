# Handwriting Studio and Export — Prompt 08

## Overview

The Studio is a local-only document workspace at `/studio`. It uses the Prompt 07 renderer and the local Noto Sans Thai shaping font to create page layouts from the user's text.

## Layout and pagination

- Text is split into Unicode grapheme clusters for width measurement and wrapping.
- Final line runs are shaped as complete strings by HarfBuzz before rendering. Thai vowel and tone-mark offsets come from the shaped glyph run.
- Supported paper presets are Auto, A4, US Letter and Custom dimensions.
- Custom paper dimensions are constrained to 80–500 mm wide and 80–700 mm high.
- Margins are independently adjustable; font size, line height and letter spacing are applied at document layout time.
- Fixed paper sizes paginate long text. Auto uses a continuous-height page.
- The preview uses an SVG viewBox with explicit width/height and `preserveAspectRatio`; zoom changes both dimensions by the same factor and never stretches the page.

## Seed and rendering

Auto seed creates a fresh unsigned 32-bit seed for each render. Fixed seed repeats the render for the same text, settings, renderer version and dataset revision. The variation amount scales the bounded variation profile of the selected Prompt 07 mode from 0–100%.

Each line is shaped independently after wrapping. It gets a deterministic derived seed from the document seed and line index. The saved manifest contains the document seed, dataset revision, unique selected sample IDs and effective document/renderer config.

## Local persistence

The Studio saves a `RenderProject` with source text, document configuration and render manifest in the existing Dexie `renderProjects` store. The most recently saved project is restored when Studio opens. Text, source samples and manifests remain in this browser's IndexedDB; there is no network upload or cloud dependency.

## Export formats

### SVG

SVG is generated from vector paths only. It does not insert the user's text as XML markup or SVG text nodes. The only path data comes from the bundled shaping font or numeric sample stroke geometry. User-controlled stroke colors are restricted to simple hexadecimal values; invalid colors fall back to a neutral ink color. This avoids interpreting user text as markup.

### PNG

The selected page SVG is rasterized locally through an image and canvas. PNG output uses up to 3× scale with maximum-dimension and pixel-count caps to avoid uncontrolled canvas allocations. PNG and SVG export the selected page.

### PDF

The PDF is created locally with jsPDF and svg2pdf.js. Each page is converted from the same vector SVG used for SVG export, preserving the HarfBuzz-derived glyph outlines and transforms instead of relying on a generic Thai system font. PDF exports all pages. The generated SVG contains only page geometry and glyph paths, not the original text as markup.

svg2pdf.js supports a subset of SVG, not arbitrary SVG documents. Studio therefore generates a deliberately small SVG subset (rect, groups, paths) that it controls. This is not a general-purpose SVG importer. Browser-specific rendering still needs visual verification on Android Chrome and iPadOS Safari.

## Fallback and export warnings

Coverage reports total shaped glyphs, handwriting replacements and reference-font fallbacks. When any glyph uses fallback, the user is warned and asked to confirm before export. The reference outline remains visible rather than inventing a handwriting sample.

## Automated tests

- Thai shaping includes a base character with stacked below and above marks.
- Thai/Latin/numbers/symbol input and explicit line breaks.
- Long text pagination and page dimensions.
- Empty text and invalid paper/typography values.
- Fixed-seed reproducibility and manifest content.
- SVG output does not contain pasted text as markup.
- PDF is generated from a Thai shaped vector page and returns a PDF document.
- RenderProject persistence in the existing local database.

## Limitations

- PNG and SVG export one selected page per file; PDF exports the complete multipage document.
- The PDF stores glyphs as vector outlines, not selectable/searchable Unicode text.
- The Studio's glyph-level sample matching depends on unambiguous source-character mapping in the Prompt 06 shaping adapter. Unsupported mappings stay on the reference font.
- Word-context sample substitution and complete OpenType GPOS calibration are not implemented.
- No physical-device visual QA or automated screenshot pack is claimed by CI.
- Export is browser-local. A browser may handle the download differently depending on device and platform.
