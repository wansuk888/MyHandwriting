import type {
  SyncEntityType,
  SyncOperation,
  SyncOutbox,
  SyncMetadataRecord,
  UUID,
} from "../glyphs/glyph-types";
import { createIsoTimestamp, createUuid } from "./id";
import { localDatabase, type MyHandwritingDatabase } from "./db";

export const SYNC_ENABLED_KEY = "sync.enabled";
export const SYNC_LAST_SYNCED_KEY = "sync.lastSyncedAt";

export function syncRevisionKey(entityType: SyncEntityType, entityId: UUID): string {
  return `sync.revision.${entityType}.${entityId}`;
}

export function syncFingerprintKey(entityType: SyncEntityType, entityId: UUID): string {
  return `sync.fingerprint.${entityType}.${entityId}`;
}

export async function setSyncEnabled(
  enabled: boolean,
  database: MyHandwritingDatabase = localDatabase,
): Promise<void> {
  const record: SyncMetadataRecord = {
    key: SYNC_ENABLED_KEY,
    value: enabled,
    updatedAt: createIsoTimestamp(),
  };
  await database.syncMetadata.put(record);
}

export async function isSyncEnabled(
  database: MyHandwritingDatabase = localDatabase,
): Promise<boolean> {
  const record = await database.syncMetadata.get(SYNC_ENABLED_KEY);
  return record?.value === true;
}

export interface EnqueueSyncOperationInput {
  entityType: SyncEntityType;
  entityId: UUID;
  operation: SyncOperation;
  baseRevision: number;
  payloadRef?: UUID | null;
  snapshot?: import("../glyphs/glyph-types").SyncOperationSnapshot | null;
}

export async function enqueueSyncOperation(
  input: EnqueueSyncOperationInput,
  database: MyHandwritingDatabase = localDatabase,
): Promise<SyncOutbox | undefined> {
  if (!(await isSyncEnabled(database))) return undefined;

  if (!Number.isSafeInteger(input.baseRevision) || input.baseRevision < 0) {
    throw new Error("Sync base revision must be a non-negative integer.");
  }

  const existing = await database.syncOutbox
    .where("entityId")
    .equals(input.entityId)
    .filter((item) =>
      item.entityType === input.entityType &&
      item.operation === input.operation &&
      item.baseRevision === input.baseRevision &&
      ["pending", "processing", "failed", "conflict"].includes(item.status)
    )
    .first();
  if (existing) return existing;

  const now = createIsoTimestamp();
  const operation: SyncOutbox = {
    id: createUuid(),
    operationId: createUuid(),
    entityType: input.entityType,
    entityId: input.entityId,
    operation: input.operation,
    payloadRef: input.payloadRef ?? null,
    baseRevision: input.baseRevision,
    createdAt: now,
    retryCount: 0,
    nextAttemptAt: now,
    status: "pending",
    lastErrorCode: null,
    ...(input.snapshot !== undefined
      ? { snapshotCaptured: true, snapshot: input.snapshot }
      : {}),
  };

  await database.syncOutbox.add(operation);
  return operation;
}

export function calculateRetryDelayMs(
  retryCount: number,
  random: () => number = Math.random,
): number {
  const safeCount = Math.max(0, Math.min(12, Math.floor(retryCount)));
  const exponential = 1000 * 2 ** safeCount;
  const jitter = 0.75 + Math.max(0, Math.min(1, random())) * 0.5;
  return Math.round(Math.min(15 * 60 * 1000, exponential * jitter));
}

export function calculateNextAttemptAt(
  retryCount: number,
  now = Date.now(),
  random: () => number = Math.random,
): string {
  return new Date(now + calculateRetryDelayMs(retryCount, random)).toISOString();
}

export interface SyncQueueSummary {
  pending: number;
  processing: number;
  synced: number;
  failed: number;
  conflict: number;
  lastSyncedAt: string | null;
}

export async function getSyncQueueSummary(
  database: MyHandwritingDatabase = localDatabase,
): Promise<SyncQueueSummary> {
  const [items, lastSynced] = await Promise.all([
    database.syncOutbox.toArray(),
    database.syncMetadata.get(SYNC_LAST_SYNCED_KEY),
  ]);

  return {
    pending: items.filter((item) => item.status === "pending").length,
    processing: items.filter((item) => item.status === "processing").length,
    synced: items.filter((item) => item.status === "synced").length,
    failed: items.filter((item) => item.status === "failed").length,
    conflict: items.filter((item) => item.status === "conflict").length,
    lastSyncedAt: typeof lastSynced?.value === "string" ? lastSynced.value : null,
  };
}

export async function saveSyncMetadata(
  key: string,
  value: string | number | boolean | null,
  database: MyHandwritingDatabase = localDatabase,
): Promise<void> {
  await database.syncMetadata.put({
    key,
    value,
    updatedAt: createIsoTimestamp(),
  });
}
