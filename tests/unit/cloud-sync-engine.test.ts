import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyHandwritingDatabase } from "../../src/modules/storage/db";
import { enqueueSyncOperation, setSyncEnabled } from "../../src/modules/storage/sync-outbox-repository";
import { syncNow } from "../../src/modules/sync/sync-engine";

describe("Cloud Sync engine safeguards", () => {
  let database: MyHandwritingDatabase;

  beforeEach(async () => {
    database = new MyHandwritingDatabase("sync-engine-test-" + crypto.randomUUID());
    await database.open();
  });

  afterEach(async () => {
    await database.delete();
    vi.restoreAllMocks();
  });

  it("does not access Auth or the network when Cloud Sync is disabled", async () => {
    const getUser = vi.fn();
    const client = { auth: { getUser } } as never;

    await expect(syncNow(client, database)).rejects.toThrow("Cloud Sync is disabled");
    expect(getUser).not.toHaveBeenCalled();
    expect(await database.syncOutbox.count()).toBe(0);
  });

  it("keeps an explicitly queued local operation when the device is offline", async () => {
    await setSyncEnabled(true, database);
    const id = crypto.randomUUID();
    await enqueueSyncOperation({
      entityType: "glyphSample",
      entityId: id,
      operation: "create",
      baseRevision: 0,
      snapshot: { metadata: { id }, strokePayload: { sampleId: id, strokes: [] } },
    }, database);

    const onlineDescriptor = Object.getOwnPropertyDescriptor(navigator, "onLine");
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });

    const getUser = vi.fn();
    const client = { auth: { getUser } } as never;
    try {
      await expect(syncNow(client, database)).rejects.toThrow("OFFLINE");
      expect(getUser).not.toHaveBeenCalled();
      await expect(database.syncOutbox.toArray()).resolves.toHaveLength(1);
      await expect(database.syncOutbox.toArray()).resolves.toMatchObject([
        { entityId: id, status: "pending" },
      ]);
    } finally {
      if (onlineDescriptor) {
        Object.defineProperty(navigator, "onLine", onlineDescriptor);
      } else {
        Reflect.deleteProperty(navigator, "onLine");
      }
    }
  });
});
