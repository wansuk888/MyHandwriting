import type { StrokePayload, UUID } from "../../glyphs/glyph-types";
import { assertUuid, createIsoTimestamp } from "../id";
import { localDatabase, type MyHandwritingDatabase } from "../db";
import { validateStrokePayload } from "./stroke-validation";
import { enqueueSyncOperation } from "../../sync/sync-outbox-repository";

export type StrokePayloadUpdate = Partial<
  Pick<
    StrokePayload,
    | "canvasWidth"
    | "canvasHeight"
    | "pressureSupported"
    | "pointerTypes"
    | "strokes"
    | "rawChecksum"
  >
>;

export interface StrokePayloadRepository {
  create(sampleId: UUID, payload: StrokePayload): Promise<void>;
  getById(id: UUID): Promise<StrokePayload | undefined>;
  getBySampleId(sampleId: UUID): Promise<StrokePayload | undefined>;
  update(id: UUID, changes: StrokePayloadUpdate): Promise<StrokePayload>;
  delete(id: UUID): Promise<void>;
}

export class DexieStrokePayloadRepository implements StrokePayloadRepository {
  constructor(private readonly database: MyHandwritingDatabase = localDatabase) {}

  async create(sampleId: UUID, payload: StrokePayload): Promise<void> {
    assertUuid(sampleId, "Stroke sample id");
    assertUuid(payload.id, "Stroke payload id");

    if (payload.sampleId !== sampleId) {
      throw new Error("Stroke payload must reference the requested sample.");
    }

    validateStrokePayload(payload);

    await this.database.transaction(
      "rw",
      this.database.glyphSamples,
      this.database.strokePayloads,
      async () => {
        const sample = await this.database.glyphSamples.get(sampleId);
        if (!sample || sample.status === "deleted") {
          throw new Error("An active glyph sample is required for a stroke payload.");
        }

        const payloadWithSameId = await this.database.strokePayloads.get(payload.id);
        if (payloadWithSameId && payloadWithSameId.sampleId !== sampleId) {
          throw new Error("Stroke payload id is already assigned to another sample.");
        }

        const currentPayload = await this.database.strokePayloads
          .where("sampleId")
          .equals(sampleId)
          .first();

        if (currentPayload && currentPayload.id !== payload.id) {
          await this.database.strokePayloads.delete(currentPayload.id);
        }

        await this.database.strokePayloads.put(payload);
        await this.database.glyphSamples.put({
          ...sample,
          strokePayloadId: payload.id,
          updatedAt: createIsoTimestamp(),
          revision: sample.revision + 1,
        });
      },
    );
  }

  getById(id: UUID): Promise<StrokePayload | undefined> {
    return this.database.strokePayloads.get(id);
  }

  getBySampleId(sampleId: UUID): Promise<StrokePayload | undefined> {
    return this.database.strokePayloads.where("sampleId").equals(sampleId).first();
  }

  async update(id: UUID, changes: StrokePayloadUpdate): Promise<StrokePayload> {
    const result = await this.database.transaction(
      "rw",
      this.database.glyphSamples,
      this.database.strokePayloads,
      async () => {
        const current = await this.database.strokePayloads.get(id);
        if (!current) {
          throw new Error("Stroke payload was not found.");
        }

        const sample = await this.database.glyphSamples.get(current.sampleId);
        if (!sample) {
          throw new Error("The owning glyph sample was not found.");
        }

        const updated: StrokePayload = {
          ...current,
          ...changes,
          id: current.id,
          sampleId: current.sampleId,
          createdAt: current.createdAt,
        };
        validateStrokePayload(updated);

        await this.database.strokePayloads.put(updated);
        const updatedSample = {
          ...sample,
          updatedAt: createIsoTimestamp(),
          revision: sample.revision + 1,
        };
        await this.database.glyphSamples.put(updatedSample);

        return { updated, baseRevision: sample.revision, updatedSample };
      },
    );
    await enqueueSyncOperation({
      entityType: "glyphSample",
      entityId: result.updated.sampleId,
      operation: "update",
      baseRevision: result.baseRevision,
      payloadRef: result.updated.id,
      snapshot: {
        metadata: result.updatedSample as unknown as Record<string, unknown>,
        strokePayload: result.updated as unknown as Record<string, unknown>,
      },
    }, this.database);
    return result.updated;
  }

  async delete(id: UUID): Promise<void> {
    const result = await this.database.transaction(
      "rw",
      this.database.glyphSamples,
      this.database.strokePayloads,
      async () => {
        const payload = await this.database.strokePayloads.get(id);
        if (!payload) {
          return;
        }

        const sample = await this.database.glyphSamples.get(payload.sampleId);
        if (!sample) {
          throw new Error("The owning glyph sample was not found.");
        }

        const now = createIsoTimestamp();
        const deletedSample = {
          ...sample,
          status: "deleted" as const,
          deletedAt: sample.deletedAt ?? now,
          updatedAt: now,
          revision: sample.revision + 1,
        };
        await this.database.glyphSamples.put(deletedSample);
        return {
          sampleId: sample.id,
          baseRevision: sample.revision,
          snapshot: {
            metadata: deletedSample as unknown as Record<string, unknown>,
            strokePayload: payload as unknown as Record<string, unknown>,
          },
        };
      },
    );
    if (result) {
      await enqueueSyncOperation({
        entityType: "glyphSample",
        entityId: result.sampleId,
        operation: "delete",
        baseRevision: result.baseRevision,
        snapshot: result.snapshot,
      }, this.database);
    }
  }
}
