# MyHandwriting Font Export Spike

This isolated research tool builds a **synthetic TrueType (TTF) test font** from a small JSON stroke dataset. It is not connected to the Next.js app, IndexedDB, Supabase, or Font Manager. The bundled dataset contains invented geometric test strokes only; it contains no user handwriting.

## Requirements

- Python 3.11 or newer
- `pip install -r requirements.txt`

The spike was executed with Python 3.13.5 and FontTools 4.63.0. Pinning 4.63.0 makes the checked-in experiment reproducible. FontTools 4.69.1 is newer, but it was not the version executed for this report.

## Build and validate

From this directory:

```bash
python build_font.py synthetic-dataset.json output/myhandwriting-spike.ttf
python -m unittest discover -s tests -v
```

Open `preview.html` from a local static web server to inspect the font in a browser. It demonstrates default glyphs, the `ss01` stylistic alternate, the `calt` contextual alternate, and Thai mark placement. The preview font is only a test artifact.

## Current prototype

- Generates TrueType `glyf` outlines from vector stroke centerlines using tapered polygon/capsule contours. It does not embed PNG or other raster images.
- Writes `cmap`, `hmtx`, `hhea`, `name`, `OS/2`, `post`, `maxp`, `GSUB`, and `GPOS` tables as applicable.
- Generates `mark` and `mkmk` positioning from supplied normalized anchors.
- Generates restricted single and contextual substitution rules (`ss01`/other stylistic sets and `calt`).
- Reopens the saved TTF and reports table/features, outline counts, file size, FontTools version and SHA-256.

## Important limitations

The geometry is a proof of concept: each line segment becomes its own tapered capsule contour. Adjacent contours are not boolean-unioned, curves are polygonal approximations, and joins/overlaps may need cleanup. Baselines, advances, side bearings and anchors are currently explicit dataset metadata, not automatically inferred from the handwriting samples. Only a small synthetic glyph set is included. There is no full Thai cmap coverage, full shaping/cluster mapping, word-context ligature system, variable font support, production-grade outline optimization, OTF/CFF output, or integration with the app's sample repositories.

Never run this builder against real user records until a separate local-only data-export contract, consent step, validation and backup/rollback flow exist. Do not upload stroke payloads to a remote build service.
