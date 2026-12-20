import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import {
  DATABASE_SCHEMA_VERSION,
  MyHandwritingDatabase,
  SCHEMA_V2,
} from "../../src/modules/storage/db";

describe("Cloud Sync IndexedDB schema", () => {
  let database: MyHandwritingDatabase | undefined;

  afterEach(async () => {
    if (database) await database.delete();
    database = undefined;
  });

  it("upgrades an existing version 2 database and preserves local sync metadata", async () => {
    const name = "cloud-sync-migration-" + crypto.randomUUID();
    const legacy = new Dexie(name);
    legacy.version(2).stores({ ...SCHEMA_V2 });
    await legacy.open();
    await legacy.table("syncMetadata").put({
      key: "sync.enabled",
      value: false,
      updatedAt: new Date().toISOString(),
    });
    await legacy.close();

    database = new MyHandwritingDatabase(name);
    await database.open();

    expect(DATABASE_SCHEMA_VERSION).toBe(3);
    expect(database.tables.map((table) => table.name)).toContain("syncConflicts");
    await expect(database.syncMetadata.get("sync.enabled")).resolves.toMatchObject({
      value: false,
    });
  });
});
