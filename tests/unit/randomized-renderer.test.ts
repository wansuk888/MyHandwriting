import { describe, expect, it } from "vitest";
import type {
  GlyphCatalog,
  GlyphSample,
  StrokePayload,
} from "../../src/modules/glyphs/glyph-types";
import type { ShapedGlyph, ThaiShapingResult } from "../../src/modules/text/harfbuzz-thai";
import { computeRendererDatasetRevision } from "../../src/modules/renderer/dataset";
import { renderShapedText } from "../../src/modules/renderer/handwriting-renderer";
import type { RendererDataset, RendererSampleAsset } from "../../src/modules/renderer/types";

const createdAt = "2026-12-20T00:00:00.000Z";

function makeSample(
  character: string,
  id: string,
  overrides: Partial<GlyphSample> = {},
): GlyphSample {
  return {
    id,
    glyphId: "glyph-" + character,
    sampleType: "glyph",
    sourceText: character,
    status: "active",
    qualityScore: null,
    randomWeight: 1,
    baseline: 0.7,
    advanceWidth: 0.7,
    anchors: {},
    boundingBox: { x: 0.2, y: 0.2, width: 0.5, height: 0.5 },
    strokePayloadId: "payload-" + id,
    createdAt,
    updatedAt: createdAt,
    revision: 1,
    deletedAt: null,
    ...overrides,
  };
}

function makePayload(
  sample: GlyphSample,
  points = [
    { x: 0.25, y: 0.3, t: 0 },
    { x: 0.6, y: 0.65, t: 20 },
  ],
): StrokePayload {
  return {
    id: sample.strokePayloadId,
    sampleId: sample.id,
    coordinateSpace: "normalized-v1",
    canvasWidth: 320,
    canvasHeight: 240,
    pressureSupported: false,
    pointerTypes: ["touch"],
    strokes: [{ pointerType: "touch", width: 3, color: "#111111", points }],
    rawChecksum: "fixture",
    createdAt,
  };
}

function makeAsset(
  character: string,
  id: string,
  sampleOverrides: Partial<GlyphSample> = {},
  points?: StrokePayload["strokes"][number]["points"],
): RendererSampleAsset {
  const sample = makeSample(character, id, sampleOverrides);
  return { character, sample, payload: makePayload(sample, points) };
}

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
    xOffset: 0,
    yOffset: 0,
    path: "M 0 0",
    extents: { xBearing: 10, yBearing: 700, width: 500, height: -700 },
    ...overrides,
  };
}

function makeResult(glyphs: ShapedGlyph[]): ThaiShapingResult {
  return {
    originalText: glyphs.map((glyph) => glyph.sourceText).join(""),
    normalizedText: glyphs.map((glyph) => glyph.sourceText).join("").normalize("NFC"),
    segmentationMethod: "intl-segmenter",
    graphemes: glyphs.map((glyph) => glyph.sourceText),
    upem: 1000,
    glyphs,
    clusterMapValid: true,
    sourceCoverageComplete: true,
    totalAdvanceX: glyphs.reduce((sum, glyph) => sum + glyph.xAdvance, 0),
    totalAdvanceY: glyphs.reduce((sum, glyph) => sum + glyph.yAdvance, 0),
  };
}

function makeDataset(samples: RendererSampleAsset[], revision = 42): RendererDataset {
  return { revision, samples };
}

function makeCatalog(character = "ก"): GlyphCatalog {
  return {
    id: "catalog-" + character,
    codePoint: "U+0E01",
    character,
    script: "thai",
    category: "consonant",
    markClass: "base",
    defaultAdvance: 0.6,
    createdAt,
  };
}

describe("randomized handwriting renderer", () => {
  it("produces the same output and deterministic manifest for the same seed, dataset and config", () => {
    const dataset = makeDataset([
      makeAsset("ก", "sample-a"),
      makeAsset("ก", "sample-b"),
    ]);
    const shaped = makeResult([
      makeGlyph(),
      makeGlyph({ glyphId: 2, cluster: 1, sourceStart: 1, sourceEnd: 2 }),
    ]);

    const first = renderShapedText(shaped, dataset, { mode: "natural", seed: 123456 });
    const second = renderShapedText(shaped, dataset, { mode: "natural", seed: 123456 });

    expect(second).toEqual(first);
    expect(first.manifest).toMatchObject({
      seed: 123456,
      datasetRevision: 42,
      config: {
        mode: "natural",
        seed: 123456,
      },
    });
    expect(first.manifest.generatedAt).toBeUndefined();
  });

  it("uses randomWeight for weighted candidate selection", () => {
    const assets = [
      makeAsset("ก", "k-major", { randomWeight: 100 }),
      makeAsset("ก", "k-minor", { randomWeight: 1 }),
      makeAsset("ข", "kh-major", { randomWeight: 100 }),
      makeAsset("ข", "kh-minor", { randomWeight: 1 }),
    ];
    const glyphs = Array.from({ length: 100 }, (_, index) => {
      const character = index % 2 === 0 ? "ก" : "ข";
      return makeGlyph({
        glyphId: index + 1,
        cluster: index,
        sourceStart: index,
        sourceEnd: index + 1,
        sourceText: character,
        sourceCharacter: character,
      });
    });

    const rendered = renderShapedText(
      makeResult(glyphs),
      makeDataset(assets),
      { mode: "random", seed: 91 },
    );
    const majorCount = rendered.glyphs.filter((entry) =>
      entry.sample?.sample.id.endsWith("major"),
    ).length;

    expect(majorCount).toBeGreaterThan(85);
  });

  it("excludes inactive and soft-deleted samples from the random pool", () => {
    const inactive = makeAsset("ก", "inactive", { status: "inactive" });
    const deleted = makeAsset("ก", "deleted", {
      status: "active",
      deletedAt: createdAt,
    });

    const rendered = renderShapedText(
      makeResult([makeGlyph()]),
      makeDataset([inactive, deleted]),
      { mode: "natural", seed: 7 },
    );

    expect(rendered.glyphs[0].sample).toBeNull();
    expect(rendered.glyphs[0].fallbackReason).toBe("no-eligible-sample");
    expect(rendered.coverage.missingSampleGlyphCount).toBe(1);
  });

  it("renders with a single eligible sample and does not throw on repeated glyphs", () => {
    const asset = makeAsset("ก", "only-sample");
    const shaped = makeResult([
      makeGlyph({ cluster: 0, sourceStart: 0, sourceEnd: 1 }),
      makeGlyph({ glyphId: 2, cluster: 1, sourceStart: 1, sourceEnd: 2 }),
      makeGlyph({ glyphId: 3, cluster: 2, sourceStart: 2, sourceEnd: 3 }),
    ]);

    const rendered = renderShapedText(
      shaped,
      makeDataset([asset]),
      { mode: "realistic", seed: 12 },
    );

    expect(rendered.glyphs).toHaveLength(3);
    expect(rendered.glyphs.every((entry) => entry.sample?.sample.id === "only-sample")).toBe(true);
    expect(rendered.coverage.handwritingGlyphCount).toBe(3);
    expect(rendered.manifest.sampleIds).toEqual(["only-sample"]);
  });

  it("shows reference fallback and a coverage reason when no sample exists", () => {
    const rendered = renderShapedText(
      makeResult([makeGlyph()]),
      makeDataset([]),
      { mode: "clean", seed: 1 },
    );

    expect(rendered.glyphs[0].sample).toBeNull();
    expect(rendered.glyphs[0].fallbackReason).toBe("no-sample");
    expect(rendered.coverage.fallbackGlyphCount).toBe(1);
    expect(rendered.coverage.entries[0].status).toBe("fallback");
  });

  it("avoids adjacent duplicate variants when more than one candidate exists", () => {
    const shaped = makeResult([
      makeGlyph({ cluster: 0, sourceStart: 0, sourceEnd: 1 }),
      makeGlyph({ glyphId: 2, cluster: 1, sourceStart: 1, sourceEnd: 2 }),
      makeGlyph({ glyphId: 3, cluster: 2, sourceStart: 2, sourceEnd: 3 }),
    ]);
    const rendered = renderShapedText(
      shaped,
      makeDataset([makeAsset("ก", "variant-a"), makeAsset("ก", "variant-b")]),
      { mode: "random", seed: 13 },
    );
    const ids = rendered.glyphs.map((entry) => entry.sample?.sample.id);

    expect(ids[0]).not.toBe(ids[1]);
    expect(ids[1]).not.toBe(ids[2]);
  });

  it("preserves HarfBuzz advances and offsets across base, above and below Thai marks", () => {
    const base = makeAsset("ก", "base-sample");
    const below = makeAsset(
      "ุ",
      "below-sample",
      { anchors: { top: { x: 0.4, y: 0.25 } } },
      [
        { x: 0.4, y: 0.25, t: 0 },
        { x: 0.5, y: 0.45, t: 10 },
      ],
    );
    const above = makeAsset(
      "้",
      "above-sample",
      { anchors: { bottom: { x: 0.55, y: 0.7 } } },
      [
        { x: 0.55, y: 0.7, t: 0 },
        { x: 0.6, y: 0.4, t: 10 },
      ],
    );
    const shaped = makeResult([
      makeGlyph({ cluster: 0, sourceStart: 0, sourceEnd: 3, sourceText: "กุ้" }),
      makeGlyph({
        glyphId: 2,
        cluster: 0,
        sourceStart: 0,
        sourceEnd: 3,
        sourceText: "กุ้",
        sourceCharacter: "ุ",
        sourceRole: "below",
        glyphClass: 3,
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
        glyphClass: 3,
        xAdvance: 0,
        xOffset: 20,
        yOffset: 90,
      }),
    ]);

    const rendered = renderShapedText(
      shaped,
      makeDataset([base, below, above]),
      { mode: "realistic", seed: 77 },
    );

    expect(rendered.glyphs.map((entry) => entry.glyph.xAdvance)).toEqual([600, 0, 0]);
    expect(rendered.glyphs[1].originX - rendered.glyphs[0].originX).toBe(570);
    expect(rendered.glyphs[2].originX - rendered.glyphs[0].originX).toBe(620);
    expect(rendered.glyphs[1].originY - rendered.glyphs[0].originY).toBe(-120);
    expect(rendered.glyphs[2].originY - rendered.glyphs[0].originY).toBe(90);
    expect(rendered.glyphs[1].strokes[0].points[0].x).toBeCloseTo(210);
    expect(rendered.glyphs[1].strokes[0].points[0].y).toBeCloseTo(0);
    expect(rendered.glyphs.every((entry) => entry.sample !== null)).toBe(true);
  });

  it("keeps raw sample and stroke payload records unchanged", () => {
    const asset = makeAsset("ก", "immutable-sample");
    const beforeSample = JSON.stringify(asset.sample);
    const beforePayload = JSON.stringify(asset.payload);

    Object.freeze(asset.sample.anchors);
    Object.freeze(asset.sample.boundingBox);
    Object.freeze(asset.sample);
    if (asset.payload) {
      Object.freeze(asset.payload.strokes[0].points[0]);
      Object.freeze(asset.payload.strokes[0].points[1]);
      Object.freeze(asset.payload.strokes[0].points);
      Object.freeze(asset.payload.strokes[0]);
      Object.freeze(asset.payload.strokes);
      Object.freeze(asset.payload);
    }

    renderShapedText(
      makeResult([makeGlyph()]),
      makeDataset([asset]),
      { mode: "natural", seed: 8 },
    );

    expect(JSON.stringify(asset.sample)).toBe(beforeSample);
    expect(JSON.stringify(asset.payload)).toBe(beforePayload);
  });

  it("computes a stable dataset revision and changes it when sample metadata changes", () => {
    const catalog = [makeCatalog()];
    const asset = makeAsset("ก", "revision-sample");
    const samples = [asset.sample];
    const payloads = [asset.payload!];

    const first = computeRendererDatasetRevision(catalog, samples, payloads);
    const second = computeRendererDatasetRevision(
      [...catalog].reverse(),
      [...samples].reverse(),
      [...payloads].reverse(),
    );
    const changed = computeRendererDatasetRevision(
      catalog,
      [{ ...asset.sample, randomWeight: 3 }],
      payloads,
    );

    expect(second).toBe(first);
    expect(changed).not.toBe(first);
  });

  it("uses the highest recorded quality score for Clean mode", () => {
    const lowerQuality = makeAsset("ก", "quality-low", { qualityScore: 20 });
    const higherQuality = makeAsset("ก", "quality-high", { qualityScore: 90 });
    const rendered = renderShapedText(
      makeResult([makeGlyph()]),
      makeDataset([lowerQuality, higherQuality]),
      { mode: "clean", seed: 99 },
    );

    expect(rendered.glyphs[0].sample?.sample.id).toBe("quality-high");
    expect(rendered.glyphs[0].variation).toEqual({ scale: 1, rotationDegrees: 0 });
  });

  it("variation amount zero disables geometry variation", () => {
    const asset = makeAsset("ก", "no-variation");
    const glyph = makeGlyph();
    const rendered = renderShapedText(
      makeResult([glyph]),
      makeDataset([asset]),
      { mode: "random", seed: 101, variationAmount: 0 },
    );

    expect(rendered.glyphs[0].variation).toEqual({
      scale: 1,
      rotationDegrees: 0,
    });
    expect(rendered.glyphs[0].originX).toBe(glyph.xOffset);
    expect(rendered.glyphs[0].originY).toBe(glyph.yOffset);
    expect(rendered.manifest.config).toMatchObject({ variationAmount: 0 });
  });

  it("rejects a variation amount outside the documented range", () => {
    expect(() =>
      renderShapedText(
        makeResult([makeGlyph()]),
        makeDataset([]),
        { mode: "natural", seed: 1, variationAmount: 101 },
      ),
    ).toThrow("between 0 and 100");
  });
});
