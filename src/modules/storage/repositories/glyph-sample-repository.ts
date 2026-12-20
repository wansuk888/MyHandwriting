import type {
  GlyphSample,
  GlyphSampleStatus,
  StrokePayload,
  UUID,
} from "../../glyphs/glyph-types";
import { assertUuid, createIsoTimestamp } from "../id";
import { localDatabase, type MyHandwritingDatabase } from "../db";
import { validateStrokePayload } from "./stroke-validation";
import { enqueueSyncOperation } from "../../sync/sync-outbox-repository";

export type GlyphSampleUpdate = Partial<
  Pick<
    GlyphSample,
    | "sampleType"
    | "sourceText"
    | "status"
    | "qualityScore"
    | "randomWeight"
    | "baseline"
    | "advanceWidth"
    | "anchors"
    | "boundingBox"
  >
>;

export interface GlyphSampleWithStroke {
  sample: GlyphSample;
  strokePayload: StrokePayload | undefined;
}

export interface GlyphSampleRepository {
  createWithStroke(sample: GlyphSample, payload: StrokePayload): Promise<void>;
  getById(id: UUID): Promise<GlyphSample | undefined>;
  getWithStroke(id: UUID): Promise<GlyphSampleWithStroke | undefined>;
  getByGlyphId(glyphId: UUID, statuses?: GlyphSampleStatus[]): Promise<GlyphSample[]>;
  listAll(): Promise<GlyphSample[]>;
  update(id: UUID, changes: GlyphSampleUpdate): Promise<GlyphSample>;
  softDelete(id: UUID): Promise<GlyphSample>;
  purgeDeleted(id: UUID): Promise<void>;
}

export class DexieGlyphSampleRepository implements GlyphSampleRepository {
  constructor(private readonly database: MyHandwritingDatabase = localDatabase) {}

  async createWithStroke(sample: GlyphSample, payload: StrokePayload): Promise<void> {
    assertUuid(sample.id, "Glyph sample id");
    assertUuid(sample.glyphId, "Glyph id");
    assertUuid(sample.strokePayloadId, "Stroke payload id");
    assertUuid(payload.id, "Stroke payload id");
    assertUuid(payload.sampleId, "Stroke sample id");

    if (payload.sampleId !== sample.id || payload.id !== sample.strokePayloadId) {
      throw new Error("Glyph sample and stroke payload references must match.");
    }

    validateStrokePayload(payload);
    const savedSample: GlyphSample = {
      ...sample,
      deletedAt: sample.deletedAt ?? null,
      updatedAt: sample.updatedAt || sample.createdAt,
    };

    await this.database.transaction(
      "rw",
      this.database.glyphCatalog,
      this.database.glyphSamples,
      this.database.strokePayloads,
      async () => {
        const glyph = await this.database.glyphCatalog.get(sample.glyphId);
        if (!glyph) {
          throw new Error("The referenced glyph catalog record does not exist.");
        }

        await this.database.glyphSamples.add(savedSample);
        await this.database.strokePayloads.add(payload);
      },
    );
    await enqueueSyncOperation({
      entityType: "glyphSample",
      entityId: sample.id,
      operation: "create",
      baseRevision: 0,
      payloadRef: payload.id,
      snapshot: {
        metadata: savedSample as unknown as Record<string, unknown>,
        strokePayload: payload as unknown as Record<string, unknown>,
      },
    }, this.database);
  }

  getById(id: UUID): Promise<GlyphSample | undefined> {
    return this.database.glyphSamples.get(id);
  }

  async getWithStroke(id: UUID): Promise<GlyphSampleWithStroke | undefined> {
    const sample = await this.database.glyphSamples.get(id);
    if (!sample) {
      return undefined;
    }

    const strokePayload = await this.database.strokePayloads.get(
      sample.strokePayloadId,
    );
    return { sample, strokePayload };
  }

  async getByGlyphId(
    glyphId: UUID,
    statuses?: GlyphSampleStatus[],
  ): Promise<GlyphSample[]> {
    const samples = await this.database.glyphSamples
      .where("glyphId")
      .equals(glyphId)
      .toArray();

    if (!statuses) {
      return samples;
    }

    return samples.filter((sample) => statuses.includes(sample.status));
  }

  listAll(): Promise<GlyphSample[]> {
    return this.database.glyphSamples.toArray();
  }

  async update(id: UUID, changes: GlyphSampleUpdate): Promise<GlyphSample> {
    const result = await this.database.transaction(
      "rw",
      this.database.glyphSamples,
      this.database.strokePayloads,
      async () => {
        const current = await this.database.glyphSamples.get(id);
        if (!current) {
          throw new Error("Glyph sample was not found.");
        }
        if (current.status === "deleted" || current.deletedAt != null) {
          throw new Error("A deleted sample cannot be edited.");
        }

        const now = createIsoTimestamp();
        const status = changes.status ?? current.status;
        const updated: GlyphSample = {
          ...current,
          ...changes,
          id: current.id,
          glyphId: current.glyphId,
          strokePayloadId: current.strokePayloadId,
          createdAt: current.createdAt,
          updatedAt: now,
          revision: current.revision + 1,
          deletedAt: status === "deleted" ? now : null,
        };

        await this.database.glyphSamples.put(updated);
        const payload = await this.database.strokePayloads.get(updated.strokePayloadId);
        return { updated, baseRevision: current.revision, payload };
      },
    );
    await enqueueSyncOperation({
      entityType: "glyphSample",
      entityId: id,
      operation: result.updated.status === "deleted" ? "delete" : "update",
      baseRevision: result.baseRevision,
      payloadRef: result.updated.strokePayloadId,
      snapshot: {
        metadata: result.updated as unknown as Record<string, unknown>,
        strokePayload: result.payload as unknown as Record<string, unknown> | undefined ?? null,
      },
    }, this.database);
    return result.updated;
  }

  softDelete(id: UUID): Promise<GlyphSample> {
    return this.update(id, { status: "deleted" });
  }

  async purgeDeleted(id: UUID): Promise<void> {
    await this.database.transaction(
      "rw",
      this.database.glyphSamples,
      this.database.strokePayloads,
      async () => {
        const sample = await this.database.glyphSamples.get(id);
        if (!sample) {
          return;
        }

        if (sample.status !== "deleted") {
          throw new Error("A sample must be soft-deleted before it can be purged.");
        }

        await this.database.strokePayloads.where("sampleId").equals(id).delete();
        await this.database.glyphSamples.delete(id);
      },
    );
  }
}
