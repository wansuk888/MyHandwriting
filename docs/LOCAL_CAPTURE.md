# Digital Handwriting Capture

## Scope

The Collect workspace records one Unicode grapheme per saved sample. A Thai base character with combining marks (for example, a consonant plus a tone mark) is accepted as one grapheme. Multi-grapheme words are intentionally not accepted in this capture step; word-context capture belongs to a later workflow.

## Pointer and coordinate handling

- Uses Pointer Events for pen, touch and mouse input.
- Captures one active pointer at a time and requests pointer capture when available.
- Pointer up, pointer cancel and lost pointer capture all finish the current partial stroke instead of silently losing points.
- Every point is normalized against the current canvas rectangle to x/y values in the 0..1 range. A resize therefore does not reinterpret previously saved coordinates.
- Timestamps are milliseconds relative to the first pointer event in the current capture session.
- Pointer type is stored per stroke. Pressure and non-zero pen tilt values are optional.

## Pressure policy

Pointer Events can report a default pressure of 0.5 when pressure is unavailable. To avoid fabricating pressure data, the capture layer only stores non-default pressure values reported by pen or touch pointers. The payload pressureSupported flag is true only when at least one point contains a retained pressure value. Mouse input never contributes pressure.

This is deliberately conservative: a pressure-capable device that reports only the default value during a sample will be recorded without pressure.

## Raw data and rendering

Raw points are buffered in memory while the user draws. Canvas preview is rendered separately. No smoothing is applied to the stored raw points. Undo and redo operate on completed strokes; Clear is undoable.

## Persistence

Saving creates or reuses the glyph catalog entry and writes the GlyphSample metadata and StrokePayload through Dexie. The metadata and raw payload are inserted in one IndexedDB read/write transaction. The UI only shows Saved after that transaction resolves. If saving fails, the drawing remains available for retry.

The sample is initially stored with status draft. No cloud upload, AI or OCR is used.

## Unsaved changes

The page warns before browser close/reload and before same-origin workspace-link navigation when a draft has unsaved changes. Discard explicitly removes the current in-memory drawing; Clear remains undoable.

## Verification

Automated tests cover pointer type normalization, pressure fallback, resize stability, pointer cancellation, history operations and single-grapheme target validation. The local database integration suite verifies transactional sample/payload persistence after close and reopen. Physical stylus/touch behavior still requires manual testing on target devices.
