import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MyHandwritingDatabase } from "../../src/modules/storage/db";
import {
  calculateNextAttemptAt,
  calculateRetryDelayMs,
  enqueueSyncOperation,
  getSyncQueueSummary,
  isSyncEnabled,
  setSyncEnabled,
} from "../../src/modules/storage/sync-outbox-repository";

describe("Sync outbox", () => {
  let database: MyHandwritingDatabase;

  beforeEach(async () => {
    database = new MyHandwritingDatabase("sync-outbox-test-" + crypto.randomUUID());
    await database.open();
  });

  afterEach(async () => {
    await database.delete();
  });

  it("does not enqueue local edits unless the user explicitly enabled Sync", async () => {
    expect(await isSyncEnabled(database)).toBe(false);
    const result = await enqueueSyncOperation({
      entityType: "glyphSample",
      entityId: crypto.randomUUID(),
      operation: "create",
      baseRevision: 0,
    }, database);
    expect(result).toBeUndefined();
    expect(await database.syncOutbox.count()).toBe(0);
  });

  it("stores a stable operation id and an immutable snapshot after opt-in", async () => {
    await setSyncEnabled(true, database);
    const entityId = crypto.randomUUID();
    const snapshot = {
      metadata: { id: entityId, sourceText: "ก", revision: 1 },
      strokePayload: { sampleId: entityId, strokes: [{ points: [{ x: 0.2, y: 0.3 }] }] },
    };
    const result = await enqueueSyncOperation({
      entityType: "glyphSample",
      entityId,
      operation: "create",
      baseRevision: 0,
      snapshot,
    }, database);

    expect(result).toBeDefined();
    expect(result?.snapshotCaptured).toBe(true);
    expect(result?.snapshot).toEqual(snapshot);
    expect(result?.operationId).toMatch(/^[0-9a-f-]{36}$/i);

    snapshot.metadata.sourceText = "changed after enqueue";
    expect(await database.syncOutbox.get(result!.id)).toMatchObject({
      snapshot: { metadata: { sourceText: "ก" } },
    });

    const duplicate = await enqueueSyncOperation({
      entityType: "glyphSample",
      entityId,
      operation: "create",
      baseRevision: 0,
    }, database);
    expect(duplicate?.id).toBe(result?.id);
  });

  it("calculates exponential retry delays with bounded jitter and a 15-minute cap", () => {
    expect(calculateRetryDelayMs(0, () => 0)).toBe(750);
    expect(calculateRetryDelayMs(0, () => 1)).toBe(1250);
    expect(calculateRetryDelayMs(4, () => 0.5)).toBe(16000);
    expect(calculateRetryDelayMs(99, () => 1)).toBe(15 * 60 * 1000);
    expect(calculateNextAttemptAt(0, 1000, () => 0)).toBe(new Date(1750).toISOString());
  });

  it("summarizes durable queue states and the last successful sync timestamp", async () => {
    await setSyncEnabled(true, database);
    const common = {
      entityType: "renderProject" as const,
      entityId: crypto.randomUUID(),
      baseRevision: 0,
    };
    await enqueueSyncOperation({ ...common, operation: "create" }, database);
    const pending = await database.syncOutbox.toArray();
    await database.syncOutbox.update(pending[0].id, { status: "synced" });
    await database.syncOutbox.add({
      id: crypto.randomUUID(),
      operationId: crypto.randomUUID(),
      entityType: "glyphSample",
      entityId: crypto.randomUUID(),
      operation: "update",
      payloadRef: null,
      baseRevision: 1,
      createdAt: new Date().toISOString(),
      retryCount: 2,
      nextAttemptAt: new Date().toISOString(),
      status: "failed",
      lastErrorCode: "NETWORK",
    });
    await database.syncOutbox.add({
      id: crypto.randomUUID(),
      operationId: crypto.randomUUID(),
      entityType: "glyphSample",
      entityId: crypto.randomUUID(),
      operation: "update",
      payloadRef: null,
      baseRevision: 1,
      createdAt: new Date().toISOString(),
      retryCount: 0,
      nextAttemptAt: new Date().toISOString(),
      status: "conflict",
      lastErrorCode: "REVISION_CONFLICT",
    });
    await database.syncMetadata.put({
      key: "sync.lastSyncedAt",
      value: "2026-12-20T00:00:00.000Z",
      updatedAt: new Date().toISOString(),
    });

    await expect(getSyncQueueSummary(database)).resolves.toEqual({
      pending: 0,
      processing: 0,
      synced: 1,
      failed: 1,
      conflict: 1,
      lastSyncedAt: "2026-12-20T00:00:00.000Z",
    });
  });
});
