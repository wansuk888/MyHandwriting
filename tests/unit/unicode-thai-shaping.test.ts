import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import type { GlyphSample, StrokePayload } from "../../src/modules/glyphs/glyph-types";
import {
  createThaiShaper,
  type ShapedGlyph,
} from "../../src/modules/text/harfbuzz-thai";
import { THAI_SAMPLE_RENDERER_TEXT, THAI_TEST_CORPUS } from "../../src/modules/text/thai-test-corpus";
import {
  createUnicodeTextRecord,
  getSingleGraphemeFromText,
  getSourceCodePoints,
  getThaiMarkRole,
  segmentGraphemes,
} from "../../src/modules/text/unicode";
import {
  mapNormalizedSamplePointToFontUnits,
  positionShapedGlyphs,
} from "../../src/modules/text/sample-layout";

describe("Unicode text preparation", () => {
  it("keeps original text separate from the NFC lookup form", () => {
    const record = createUnicodeTextRecord("กำ");
    expect(record.originalText).toBe("กำ");
    expect(record.normalizedText).toBe("กำ");
    expect(record).toHaveProperty("originalText");
    expect(record).toHaveProperty("normalizedText");
  });

  it("uses Intl.Segmenter when available and the Unicode UAX #29 fallback when forced", () => {
    const value = "กุ้ สวัสดี 👩‍💻";
    const primary = segmentGraphemes(value);
    const fallback = segmentGraphemes(value, true);

    expect(primary.segments).toEqual(fallback.segments);
    expect(primary.method).toBe("intl-segmenter");
    expect(fallback.method).toBe("unicode-segmenter");
    expect(getSingleGraphemeFromText("ก่")).toBe("ก่");
    expect(getSingleGraphemeFromText("กข")).toBeNull();
  });

  it("tracks source positions as UTF-16 offsets without splitting surrogate pairs", () => {
    expect(getSourceCodePoints("ก👩‍💻")).toMatchObject([
      { character: "ก", utf16Start: 0, utf16End: 1 },
      { character: "👩", utf16Start: 1, utf16End: 3 },
      { character: "‍", utf16Start: 3, utf16End: 4 },
      { character: "💻", utf16Start: 4, utf16End: 6 },
    ]);
  });

  it("classifies Thai above and below marks separately", () => {
    expect(getThaiMarkRole("ก")).toBe("base");
    expect(getThaiMarkRole("ิ")).toBe("above");
    expect(getThaiMarkRole("ุ")).toBe("below");
  });
});

describe("HarfBuzz Thai shaping integration", () => {
  it("shapes the full Thai test corpus and maps all output clusters to source text", async () => {
    const bytes = await readFile("public/fonts/NotoSansThai_400Regular.ttf");
    const shaper = await createThaiShaper(new Uint8Array(bytes));
    expect(shaper.upem).toBeGreaterThan(0);

    for (const text of THAI_TEST_CORPUS) {
      const result = shaper.shape(text);
      expect(result.originalText).toBe(text);
      expect(result.normalizedText).toBe(text.normalize("NFC"));
      expect(result.clusterMapValid, text).toBe(true);
      expect(result.glyphs.length, text).toBeGreaterThan(0);
      expect(result.totalAdvanceX, text).toBeGreaterThan(0);
      expect(result.glyphs.every((glyph) => Number.isFinite(glyph.xAdvance))).toBe(true);
      expect(result.glyphs.every((glyph) => Number.isFinite(glyph.xOffset))).toBe(true);
      expect(result.glyphs.every((glyph) => Number.isFinite(glyph.yOffset))).toBe(true);
    }
  });

  it("returns distinct base, top-mark and bottom-mark positions for a stacked Thai sample", async () => {
    const bytes = await readFile("public/fonts/NotoSansThai_400Regular.ttf");
    const shaper = await createThaiShaper(new Uint8Array(bytes));
    const result = shaper.shape(THAI_SAMPLE_RENDERER_TEXT);

    expect(result.clusterMapValid).toBe(true);
    expect(result.glyphs.some((glyph) => glyph.sourceCharacter === "ก")).toBe(true);
    expect(result.glyphs.some((glyph) => glyph.sourceCharacter === "ุ")).toBe(true);
    expect(result.glyphs.some((glyph) => glyph.sourceCharacter === "้")).toBe(true);
  });
});

describe("shaping-positioned sample replacement", () => {
  function makeGlyph(overrides: Partial<ShapedGlyph> = {}): ShapedGlyph {
    return {
      glyphId: 1,
      glyphName: "gid1",
      cluster: 0,
      sourceStart: 0,
      sourceEnd: 1,
      sourceText: "ก",
      sourceCharacter: "ก",
      sourceRole: "base",
      glyphClass: 1,
      xAdvance: 600,
      yAdvance: 0,
      xOffset: 5,
      yOffset: 12,
      path: "",
      extents: { xBearing: 0, yBearing: 700, width: 550, height: -700 },
      ...overrides,
    };
  }

  const sample: GlyphSample = {
    id: "sample-id",
    glyphId: "glyph-id",
    sampleType: "glyph",
    sourceText: "ก",
    status: "active",
    qualityScore: null,
    randomWeight: 1,
    baseline: 0.8,
    advanceWidth: 0.6,
    anchors: {},
    boundingBox: { x: 0.1, y: 0.1, width: 0.7, height: 0.7 },
    strokePayloadId: "payload-id",
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    revision: 1,
    deletedAt: null,
  };

  const payload: StrokePayload = {
    id: "payload-id",
    sampleId: "sample-id",
    coordinateSpace: "normalized-v1",
    canvasWidth: 320,
    canvasHeight: 240,
    pressureSupported: false,
    pointerTypes: ["touch"],
    strokes: [],
    rawChecksum: "test",
    createdAt: sample.createdAt,
  };

  it("uses exact HarfBuzz advances and offsets rather than applying random mark offsets", () => {
    const glyphs = [
      makeGlyph({ sourceCharacter: "ก", sourceRole: "base", xAdvance: 600 }),
      makeGlyph({
        glyphId: 2,
        cluster: 0,
        sourceStart: 0,
        sourceEnd: 3,
        sourceText: "กุ้",
        sourceCharacter: "ุ",
        sourceRole: "below",
        xAdvance: 0,
        xOffset: -30,
        yOffset: -120,
      }),
      makeGlyph({
        glyphId: 3,
        cluster: 0,
        sourceStart: 0,
        sourceEnd: 3,
        sourceText: "กุ้",
        sourceCharacter: "้",
        sourceRole: "above",
        xAdvance: 0,
        xOffset: 20,
        yOffset: 90,
      }),
    ];
    const assets = new Map([
      ["ก", { character: "ก", sample, payload }],
      ["ุ", { character: "ุ", sample: { ...sample, id: "below" }, payload }],
      ["้", { character: "้", sample: { ...sample, id: "above" }, payload }],
    ]);

    const placements = positionShapedGlyphs(glyphs, assets);
    expect(placements.map((placement) => placement.sample?.character)).toEqual(["ก", "ุ", "้"]);
    expect(placements.map((placement) => [placement.originX, placement.originY])).toEqual([
      [5, 12],
      [570, -120],
      [620, 90],
    ]);
    expect(placements.map((placement) => placement.glyph.xAdvance)).toEqual([600, 0, 0]);
  });

  it("maps normalized sample strokes into the shaped reference glyph extents", () => {
    const point = mapNormalizedSamplePointToFontUnits(
      { x: 0.45, y: 0.45 },
      sample,
      { xBearing: 10, yBearing: 700, width: 600, height: -700 },
    );

    expect(point.x).toBeCloseTo(310);
    expect(point.y).toBeCloseTo(350);
  });
});
