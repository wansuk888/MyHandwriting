import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  CompositionSample,
  GlyphCatalog,
  GlyphSample,
  StrokePayload,
  UUID,
} from "../../src/modules/glyphs/glyph-types";
import {
  buildGlyphLibraryRows,
  filterGlyphLibraryRows,
  getCoverageLevel,
  isRandomPoolEligible,
  summarizeCompositionCoverage,
  summarizeGlyphCoverage,
} from "../../src/modules/glyphs/glyph-library";
import { MyHandwritingDatabase } from "../../src/modules/storage/db";
import { createUuid } from "../../src/modules/storage/id";
import { DexieGlyphCatalogRepository, DexieGlyphSampleRepository } from "../../src/modules/storage/repositories";

let database: MyHandwritingDatabase;
let catalogRepository: DexieGlyphCatalogRepository;
let sampleRepository: DexieGlyphSampleRepository;

function makeCatalog(
  character: string,
  codePoint: string,
  category: GlyphCatalog["category"] = "consonant",
): GlyphCatalog {
  return {
    id: createUuid(),
    codePoint,
    character,
    script: "thai",
    category,
    markClass: "base",
    defaultAdvance: 0.6,
    createdAt: "2026-12-20T00:00:00.000Z",
  };
}

function makeSample(
  glyphId: UUID,
  status: GlyphSample["status"],
  randomWeight = 1,
): GlyphSample {
  const now = "2026-12-20T00:00:00.000Z";
  return {
    id: createUuid(),
    glyphId,
    sampleType: "glyph",
    sourceText: "ก",
    status,
    qualityScore: null,
    randomWeight,
    baseline: 0.8,
    advanceWidth: 0.6,
    anchors: {},
    boundingBox: { x: 0.1, y: 0.1, width: 0.7, height: 0.7 },
    strokePayloadId: createUuid(),
    createdAt: now,
    updatedAt: now,
    revision: 1,
    deletedAt: null,
  };
}

function makePayload(sample: GlyphSample): StrokePayload {
  return {
    id: sample.strokePayloadId,
    sampleId: sample.id,
    coordinateSpace: "normalized-v1",
    canvasWidth: 320,
    canvasHeight: 240,
    pressureSupported: false,
    pointerTypes: ["touch"],
    strokes: [{
      pointerType: "touch",
      width: 3,
      color: "#111111",
      points: [{ x: 0.2, y: 0.3, t: 0 }, { x: 0.5, y: 0.6, t: 24 }],
    }],
    rawChecksum: "test-checksum",
    createdAt: sample.createdAt,
  };
}

beforeEach(async () => {
  database = new MyHandwritingDatabase("myhandwriting-glyph-library-" + createUuid());
  await database.open();
  catalogRepository = new DexieGlyphCatalogRepository(database);
  sampleRepository = new DexieGlyphSampleRepository(database);
});

afterEach(async () => {
  await database.delete();
});

describe("Glyph Library coverage and filtering", () => {
  it("classifies missing, low and adequate coverage using an adjustable threshold", () => {
    expect(getCoverageLevel(0, 4)).toBe("missing");
    expect(getCoverageLevel(1, 4)).toBe("low");
    expect(getCoverageLevel(3, 4)).toBe("low");
    expect(getCoverageLevel(4, 4)).toBe("adequate");
    expect(getCoverageLevel(20, 20)).toBe("adequate");
  });

  it("counts only active, non-deleted samples as glyph coverage", () => {
    const glyph = makeCatalog("ก", "U+0E01");
    const samples = [
      makeSample(glyph.id, "active"),
      makeSample(glyph.id, "active"),
      makeSample(glyph.id, "draft"),
      makeSample(glyph.id, "inactive"),
      { ...makeSample(glyph.id, "active"), deletedAt: "2026-12-20T00:00:00.000Z" },
      makeSample(glyph.id, "deleted"),
    ];

    const rows = buildGlyphLibraryRows([glyph], samples, 2);
    expect(rows[0]?.activeSampleCount).toBe(2);
    expect(rows[0]?.coverage).toBe("adequate");
    expect(rows[0]?.samples).toHaveLength(6);
    expect(summarizeGlyphCoverage(rows)).toMatchObject({
      totalGlyphs: 1,
      adequateGlyphs: 1,
      lowGlyphs: 0,
      missingGlyphs: 0,
      activeSamples: 2,
    });
  });

  it("filters by script, category, effective status, coverage and searchable metadata", () => {
    const consonant = makeCatalog("ก", "U+0E01", "consonant");
    const vowel = makeCatalog("า", "U+0E32", "vowel");
    const rows = buildGlyphLibraryRows(
      [consonant, vowel],
      [makeSample(consonant.id, "active"), makeSample(vowel.id, "draft")],
      3,
    );

    const baseFilters = {
      script: "thai" as const,
      category: "consonant" as const,
      status: "active" as const,
      coverage: "low" as const,
      search: "u+0e01",
    };

    expect(filterGlyphLibraryRows(rows, baseFilters).map((row) => row.glyph.id)).toEqual([
      consonant.id,
    ]);
    expect(filterGlyphLibraryRows(rows, { ...baseFilters, search: "ก" })).toHaveLength(1);
    expect(filterGlyphLibraryRows(rows, { ...baseFilters, search: "missing-label" })).toHaveLength(0);
  });

  it("includes a sample in the random pool only when active with positive weight", () => {
    expect(isRandomPoolEligible(makeSample("glyph" as UUID, "active", 1))).toBe(true);
    expect(isRandomPoolEligible(makeSample("glyph" as UUID, "active", 0))).toBe(false);
    expect(isRandomPoolEligible(makeSample("glyph" as UUID, "draft", 1))).toBe(false);
    expect(isRandomPoolEligible(makeSample("glyph" as UUID, "inactive", 1))).toBe(false);
    const tombstone = { ...makeSample("glyph" as UUID, "active"), deletedAt: "2026-12-20T00:00:00.000Z" };
    expect(isRandomPoolEligible(tombstone)).toBe(false);
  });

  it("summarizes composition coverage separately and excludes drafts and tombstones", () => {
    const base: CompositionSample = {
      id: createUuid(),
      text: "ภาษาไทย",
      normalizedText: "ภาษาไทย",
      script: "thai",
      sampleIds: [],
      strokePayloadId: createUuid(),
      contextType: "word",
      status: "active",
      qualityScore: null,
      createdAt: "2026-12-20T00:00:00.000Z",
      revision: 1,
    };
    const summary = summarizeCompositionCoverage([
      base,
      { ...base, id: createUuid(), createdAt: "2026-12-21T00:00:00.000Z" },
      { ...base, id: createUuid(), normalizedText: "สวัสดี", text: "สวัสดี", status: "draft" },
      { ...base, id: createUuid(), status: "active", deletedAt: "2026-12-22T00:00:00.000Z" },
    ]);

    expect(summary.activeSamples).toBe(2);
    expect(summary.distinctTexts).toBe(1);
    expect(summary.latestSamples).toHaveLength(2);
  });

  it("soft-deletes a sample without purging its raw strokes or counting it as coverage", async () => {
    const glyph = makeCatalog("ก", "U+0E01");
    await catalogRepository.create(glyph);

    const sample = makeSample(glyph.id, "active");
    const payload = makePayload(sample);
    await sampleRepository.createWithStroke(sample, payload);

    const deleted = await sampleRepository.softDelete(sample.id);
    expect(deleted.status).toBe("deleted");
    expect(deleted.deletedAt).not.toBeNull();
    expect(await database.strokePayloads.get(payload.id)).toEqual(payload);

    const rows = buildGlyphLibraryRows(
      await catalogRepository.list(),
      await sampleRepository.listAll(),
      5,
    );
    expect(rows[0]?.activeSampleCount).toBe(0);
    expect(rows[0]?.coverage).toBe("missing");
    expect(rows[0]?.samples[0]?.status).toBe("deleted");
  });
});
