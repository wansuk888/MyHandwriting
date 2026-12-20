import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GlyphCatalog, GlyphSample, StrokePayload } from "../../src/modules/glyphs/glyph-types";
import { createUuid } from "../../src/modules/storage/id";
import { MyHandwritingDatabase } from "../../src/modules/storage/db";
import {
  createBackupBlob,
  decodeStoredZip,
  encodeStoredZip,
  importBackupFile,
  inspectBackupFile,
} from "../../src/modules/backup/backup-service";

let database: MyHandwritingDatabase;

function makeCatalog(): GlyphCatalog {
  return {
    id: createUuid(),
    codePoint: "U+0E01",
    character: "ก",
    script: "thai",
    category: "consonant",
    markClass: "base",
    defaultAdvance: 0.6,
    createdAt: "2026-12-20T00:00:00.000Z",
  };
}

function makeSample(glyphId: string): GlyphSample {
  const id = createUuid();
  return {
    id,
    glyphId,
    sampleType: "glyph",
    sourceText: "ก",
    status: "active",
    qualityScore: null,
    randomWeight: 1,
    baseline: 0.8,
    advanceWidth: 0.6,
    anchors: {},
    boundingBox: { x: 0.1, y: 0.1, width: 0.7, height: 0.7 },
    strokePayloadId: createUuid(),
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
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
      points: [
        { x: 0.2, y: 0.3, t: 0 },
        { x: 0.5, y: 0.6, t: 24 },
      ],
    }],
    rawChecksum: "test-checksum",
    createdAt: "2026-12-20T00:00:00.000Z",
  };
}

async function seedOneSample(target: MyHandwritingDatabase) {
  const glyph = makeCatalog();
  const sample = makeSample(glyph.id);
  await target.transaction("rw", target.glyphCatalog, target.glyphSamples, target.strokePayloads, async () => {
    await target.glyphCatalog.add(glyph);
    await target.glyphSamples.add(sample);
    await target.strokePayloads.add(makePayload(sample));
  });
  return { glyph, sample };
}

function asNamedFile(blob: Blob): Blob & { name: string } {
  return Object.assign(blob, { name: "test-backup.zip" });
}

async function rebuildWithUpdatedManifest(
  entries: Map<string, Uint8Array>,
  path: string,
  data: Uint8Array,
): Promise<Blob> {
  entries.set(path, data);
  const manifest = JSON.parse(new TextDecoder().decode(entries.get("manifest.json")!));
  const file = manifest.files.find((item: { path: string }) => item.path === path);
  const copy = data.slice();
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer as ArrayBuffer);
  file.size = data.length;
  file.sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  entries.set("manifest.json", new TextEncoder().encode(JSON.stringify(manifest, null, 2) + "\n"));
  const bytes = encodeStoredZip([...entries.entries()].map(([name, content]) => ({ name, data: content })));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Blob([buffer], { type: "application/zip" });
}


beforeEach(async () => {
  database = new MyHandwritingDatabase("backup-test-" + createUuid());
  await database.open();
});

afterEach(async () => {
  await database.delete();
});

describe("MyHandwriting backup and import", () => {
  it("exports a valid ZIP with a readable manifest and complete linked data", async () => {
    const { glyph, sample } = await seedOneSample(database);
    const blob = await createBackupBlob(database, { theme: "dark" });
    const entries = decodeStoredZip(new Uint8Array(await blob.arrayBuffer()));
    const manifest = JSON.parse(new TextDecoder().decode(entries.get("manifest.json")!));

    expect(blob.type).toBe("application/zip");
    expect(manifest.formatVersion).toBe(1);
    expect(manifest.schemaVersion).toBe(3);
    expect(manifest.counts).toMatchObject({ glyphCatalog: 1, glyphSamples: 1, strokePayloads: 1 });
    expect(entries.has("settings/preferences.json")).toBe(true);
    expect(entries.has("sync/auth-token.json")).toBe(false);
    const inspectionDatabase = new MyHandwritingDatabase("backup-inspection-" + createUuid());
    await inspectionDatabase.open();
    try {
      const inspected = await inspectBackupFile(asNamedFile(blob), inspectionDatabase);
      expect(inspected.conflicts.total).toBe(0);
      expect(inspected.counts.glyphCatalog).toBe(1);
    } finally {
      await inspectionDatabase.delete();
    }
    expect(glyph.id).toBe(sample.glyphId);
  });

  it("rejects a malformed archive and invalid JSON payload", async () => {
    const malformed = asNamedFile(new Blob(["not a zip"], { type: "application/zip" }));
    await expect(inspectBackupFile(malformed, database)).rejects.toThrow(/valid ZIP/i);
  });

  it("detects a SHA-256 checksum mismatch before importing", async () => {
    await seedOneSample(database);
    const blob = await createBackupBlob(database);
    const entries = decodeStoredZip(new Uint8Array(await blob.arrayBuffer()));
    const catalogPath = "data/glyph-catalog.json";
    const catalog = JSON.parse(new TextDecoder().decode(entries.get(catalogPath)!));
    catalog[0].character = "ข";
    entries.set(catalogPath, new TextEncoder().encode(JSON.stringify(catalog, null, 2) + "\n"));
    const tampered = encodeStoredZip([...entries.entries()].map(([name, data]) => ({ name, data })));
    const tamperedBuffer = tampered.buffer.slice(tampered.byteOffset, tampered.byteOffset + tampered.byteLength) as ArrayBuffer;
    await expect(inspectBackupFile(asNamedFile(new Blob([tamperedBuffer])), database)).rejects.toThrow(/SHA-256 checksum mismatch/i);
  });

  it("rejects malformed JSON even when the manifest checksum is updated", async () => {
    await seedOneSample(database);
    const backup = await createBackupBlob(database);
    const entries = decodeStoredZip(new Uint8Array(await backup.arrayBuffer()));
    const malformed = await rebuildWithUpdatedManifest(
      entries,
      "data/glyph-catalog.json",
      new TextEncoder().encode("{"),
    );
    await expect(inspectBackupFile(asNamedFile(malformed), database)).rejects.toThrow(/valid UTF-8 JSON/i);
  });

  it("rejects a sample whose linked stroke payload is missing even when checksums are valid", async () => {
    await seedOneSample(database);
    const backup = await createBackupBlob(database);
    const entries = decodeStoredZip(new Uint8Array(await backup.arrayBuffer()));
    const partial = await rebuildWithUpdatedManifest(
      entries,
      "data/stroke-payloads.json",
      new TextEncoder().encode("[]\n"),
    );
    await expect(inspectBackupFile(asNamedFile(partial), database)).rejects.toThrow(/missing its matching stroke payload/i);
  });

  it("reports duplicate IDs and supports skip-existing and duplicate-as-new policies", async () => {
    await seedOneSample(database);
    const backup = await createBackupBlob(database);
    const inspection = await inspectBackupFile(asNamedFile(backup), database);
    expect(inspection.conflicts.glyphCatalog).toBe(1);
    expect(inspection.conflicts.glyphSamples).toBe(1);

    const skipped = await importBackupFile(backup, "skip-existing", database);
    expect(skipped.skipped).toBeGreaterThanOrEqual(2);
    expect(await database.glyphSamples.count()).toBe(1);

    const duplicated = await importBackupFile(backup, "duplicate-as-new", database);
    expect(duplicated.added).toBeGreaterThanOrEqual(1);
    expect(await database.glyphCatalog.count()).toBe(1);
    expect(await database.glyphSamples.count()).toBe(2);
    expect(await database.strokePayloads.count()).toBe(2);
  });

  it("replaces matching records only when the explicit replace policy is selected", async () => {
    const { glyph, sample } = await seedOneSample(database);
    const backup = await createBackupBlob(database);
    await database.glyphSamples.update(sample.id, { sourceText: "old local value" });
    const replaced = await importBackupFile(backup, "replace", database);
    expect(replaced.replaced).toBeGreaterThanOrEqual(1);
    expect((await database.glyphSamples.get(sample.id))?.sourceText).toBe("ก");
    expect(await database.glyphCatalog.get(glyph.id)).toBeDefined();
  });

  it("rolls back all writes when one table write fails", async () => {
    const source = new MyHandwritingDatabase("backup-source-" + createUuid());
    await source.open();
    await seedOneSample(source);
    const backup = await createBackupBlob(source);
    await source.delete();

    database.glyphSamples.hook("creating", () => {
      throw new Error("simulated import write failure");
    });
    await expect(importBackupFile(backup, "replace", database)).rejects.toThrow(/simulated import write failure/i);
    expect(await database.glyphCatalog.count()).toBe(0);
    expect(await database.glyphSamples.count()).toBe(0);
    expect(await database.strokePayloads.count()).toBe(0);
  });
});
