import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  GlyphCatalog,
  GlyphSample,
  StrokePayload,
  UUID,
} from "../../src/modules/glyphs/glyph-types";
import {
  MyHandwritingDatabase,
  SCHEMA_V1,
} from "../../src/modules/storage/db";
import { createUuid } from "../../src/modules/storage/id";
import {
  DexieGlyphCatalogRepository,
  DexieGlyphSampleRepository,
  DexieStrokePayloadRepository,
} from "../../src/modules/storage/repositories";

let database: MyHandwritingDatabase;
let catalogRepository: DexieGlyphCatalogRepository;
let sampleRepository: DexieGlyphSampleRepository;
let strokeRepository: DexieStrokePayloadRepository;

function makeCatalog(id = createUuid()): GlyphCatalog {
  return {
    id,
    codePoint: "U+0E01",
    character: "ก",
    script: "thai",
    category: "consonant",
    markClass: "base",
    defaultAdvance: 0.6,
    createdAt: "2026-12-20T00:00:00.000Z",
  };
}

function makeSample(glyphId: UUID, id = createUuid(), payloadId = createUuid()): GlyphSample {
  return {
    id,
    glyphId,
    sampleType: "glyph",
    sourceText: "ก",
    status: "draft",
    qualityScore: null,
    randomWeight: 1,
    baseline: 0.8,
    advanceWidth: 0.6,
    anchors: {},
    boundingBox: { x: 0.1, y: 0.1, width: 0.7, height: 0.7 },
    strokePayloadId: payloadId,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    revision: 1,
    deletedAt: null,
  };
}

function makePayload(sampleId: UUID, id = createUuid()): StrokePayload {
  return {
    id,
    sampleId,
    coordinateSpace: "normalized-v1",
    canvasWidth: 320,
    canvasHeight: 240,
    pressureSupported: false,
    pointerTypes: ["touch"],
    strokes: [
      {
        pointerType: "touch",
        width: 3,
        color: "#111111",
        points: [
          { x: 0.2, y: 0.3, t: 0 },
          { x: 0.5, y: 0.6, t: 24 },
        ],
      },
    ],
    rawChecksum: "test-checksum",
    createdAt: "2026-12-20T00:00:00.000Z",
  };
}

beforeEach(async () => {
  database = new MyHandwritingDatabase("myhandwriting-test-" + createUuid());
  await database.open();
  catalogRepository = new DexieGlyphCatalogRepository(database);
  sampleRepository = new DexieGlyphSampleRepository(database);
  strokeRepository = new DexieStrokePayloadRepository(database);
});

afterEach(async () => {
  await database.delete();
});

describe("local repositories", () => {
  it("supports catalog and sample CRUD with linked raw stroke data", async () => {
    const catalog = makeCatalog();
    await catalogRepository.create(catalog);

    expect(await catalogRepository.getById(catalog.id)).toEqual(catalog);
    expect(await catalogRepository.getByCodePoint(catalog.codePoint)).toEqual(catalog);

    const changedCatalog = await catalogRepository.update(catalog.id, {
      defaultAdvance: 0.72,
    });
    expect(changedCatalog.defaultAdvance).toBe(0.72);
    expect(await catalogRepository.list()).toHaveLength(1);

    const sample = makeSample(catalog.id);
    const payload = makePayload(sample.id, sample.strokePayloadId);
    await sampleRepository.createWithStroke(sample, payload);

    expect(await sampleRepository.getById(sample.id)).toMatchObject({
      id: sample.id,
      strokePayloadId: payload.id,
    });
    expect(await sampleRepository.getWithStroke(sample.id)).toEqual({
      sample,
      strokePayload: payload,
    });
    expect(await sampleRepository.getByGlyphId(catalog.id, ["draft"])).toHaveLength(1);

    const replacementPayload = makePayload(sample.id);
    await strokeRepository.create(sample.id, replacementPayload);
    expect(await strokeRepository.getById(payload.id)).toBeUndefined();
    expect((await sampleRepository.getById(sample.id))?.strokePayloadId).toBe(
      replacementPayload.id,
    );

    const changedSample = await sampleRepository.update(sample.id, {
      sourceText: "ก",
      randomWeight: 2,
    });
    expect(changedSample.revision).toBe(3);
    expect(changedSample.randomWeight).toBe(2);

    const changedPayload = await strokeRepository.update(replacementPayload.id, {
      strokes: [
        {
          pointerType: "touch",
          width: 4,
          color: "#222222",
          points: [{ x: 0.25, y: 0.35, t: 0 }],
        },
      ],
      rawChecksum: "updated-checksum",
    });
    expect(changedPayload.rawChecksum).toBe("updated-checksum");
    expect((await strokeRepository.getBySampleId(sample.id))?.rawChecksum).toBe(
      "updated-checksum",
    );

    await strokeRepository.delete(replacementPayload.id);
    expect((await sampleRepository.getById(sample.id))?.status).toBe("deleted");
    expect(await strokeRepository.getById(replacementPayload.id)).toBeDefined();

    await sampleRepository.purgeDeleted(sample.id);
    expect(await sampleRepository.getById(sample.id)).toBeUndefined();
    expect(await strokeRepository.getById(replacementPayload.id)).toBeUndefined();

    await catalogRepository.delete(catalog.id);
    expect(await catalogRepository.getById(catalog.id)).toBeUndefined();
  });

  it("rolls back sample metadata when saving its payload fails", async () => {
    const catalog = makeCatalog();
    await catalogRepository.create(catalog);

    const firstSample = makeSample(catalog.id);
    const firstPayload = makePayload(firstSample.id, firstSample.strokePayloadId);
    await sampleRepository.createWithStroke(firstSample, firstPayload);

    const secondSample = makeSample(catalog.id, createUuid(), firstPayload.id);
    const collidingPayload = makePayload(secondSample.id, firstPayload.id);

    await expect(
      sampleRepository.createWithStroke(secondSample, collidingPayload),
    ).rejects.toBeTruthy();

    expect(await sampleRepository.getById(secondSample.id)).toBeUndefined();
    expect(await strokeRepository.getById(firstPayload.id)).toEqual(firstPayload);
    expect(await database.glyphSamples.count()).toBe(1);
    expect(await database.strokePayloads.count()).toBe(1);
  });

  it("persists records after closing and reopening the database", async () => {
    const catalog = makeCatalog();
    await catalogRepository.create(catalog);

    const sample = makeSample(catalog.id);
    const payload = makePayload(sample.id, sample.strokePayloadId);
    await sampleRepository.createWithStroke(sample, payload);

    const name = database.name;
    database.close();

    database = new MyHandwritingDatabase(name);
    await database.open();
    sampleRepository = new DexieGlyphSampleRepository(database);
    strokeRepository = new DexieStrokePayloadRepository(database);

    const restored = await sampleRepository.getWithStroke(sample.id);
    expect(restored?.sample.id).toBe(sample.id);
    expect(restored?.strokePayload?.strokes[0]?.points).toEqual(
      payload.strokes[0]?.points,
    );
  });
});

describe("database migrations", () => {
  it("backfills update and tombstone metadata when upgrading schema version 1", async () => {
    const name = "myhandwriting-migration-" + createUuid();
    const legacy = new Dexie(name);
    legacy.version(1).stores({ ...SCHEMA_V1 });
    await legacy.open();

    const catalog = makeCatalog();
    const sample = makeSample(catalog.id);
    const oldSample = { ...sample } as Partial<GlyphSample> & Record<string, unknown>;
    delete oldSample.updatedAt;
    delete oldSample.deletedAt;
    await legacy.table("glyphSamples").add(oldSample);
    legacy.close();

    const migrated = new MyHandwritingDatabase(name);
    await migrated.open();

    const restored = await migrated.glyphSamples.get(sample.id);
    expect(restored?.updatedAt).toBe(sample.createdAt);
    expect(restored?.deletedAt).toBeNull();

    await migrated.delete();
  });
});
