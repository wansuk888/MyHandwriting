import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  GlyphCatalog,
  GlyphSample,
  SyncConflictRecord,
  SyncEntityType,
  SyncOutbox,
  SyncOperationSnapshot,
  UUID,
} from "../glyphs/glyph-types";
import { createIsoTimestamp, createUuid } from "../storage/id";
import { localDatabase, type MyHandwritingDatabase } from "../storage/db";
import {
  calculateNextAttemptAt,
  enqueueSyncOperation,
  getSyncQueueSummary,
  isSyncEnabled,
  saveSyncMetadata,
  setSyncEnabled,
  syncFingerprintKey,
  syncRevisionKey,
  SYNC_LAST_SYNCED_KEY,
} from "../storage/sync-outbox-repository";

export const CLOUD_SYNC_BUCKET = "myhandwriting-sync";

interface CloudEntityRow {
  project_id: UUID;
  owner_id: UUID;
  entity_type: SyncEntityType;
  entity_id: UUID;
  revision: number;
  metadata: Record<string, unknown> | null;
  payload_path: string | null;
  deleted_at: string | null;
  updated_at: string;
}

interface LocalSnapshot {
  entity: Record<string, unknown> | null;
  strokePayload: Record<string, unknown> | null;
}

interface CloudSyncProject {
  id: UUID;
  name: string;
}

interface ApplyOperationResult {
  status: "applied" | "conflict";
  server_revision: number;
  remote_metadata: Record<string, unknown> | null;
  remote_payload_path: string | null;
  remote_deleted_at?: string | null;
}

function revisionless(record: Record<string, unknown>): Record<string, unknown> {
  const { revision: _revision, ...metadata } = record;
  return metadata;
}

function snapshotFingerprint(snapshot: LocalSnapshot | null): string {
  if (!snapshot?.entity) return "deleted";
  return JSON.stringify({
    entity: revisionless(snapshot.entity),
    strokePayload: snapshot.strokePayload,
  });
}

function entityKey(type: SyncEntityType, id: UUID): string {
  return `${type}:${id}`;
}

function getTable(database: MyHandwritingDatabase, entityType: SyncEntityType) {
  switch (entityType) {
    case "glyphCatalog": return database.glyphCatalog;
    case "glyphSample": return database.glyphSamples;
    case "compositionSample": return database.compositionSamples;
    case "collectionSession": return database.collectionSessions;
    case "renderProject": return database.renderProjects;
    case "fontProject": return database.fontProjects;
  }
}

async function readLocalSnapshot(
  entityType: SyncEntityType,
  entityId: UUID,
  database: MyHandwritingDatabase,
): Promise<LocalSnapshot | null> {
  const entity = await getTable(database, entityType).get(entityId) as unknown as Record<string, unknown> | undefined;
  if (!entity) return null;

  let strokePayload: Record<string, unknown> | null = null;
  if ((entityType === "glyphSample" || entityType === "compositionSample") && typeof entity.strokePayloadId === "string") {
    strokePayload = await database.strokePayloads.get(entity.strokePayloadId) as unknown as Record<string, unknown> | undefined ?? null;
  }

  return { entity, strokePayload };
}

async function listLocalSnapshots(
  database: MyHandwritingDatabase,
): Promise<Array<{ entityType: SyncEntityType; entityId: UUID; snapshot: LocalSnapshot }>> {
  const result: Array<{ entityType: SyncEntityType; entityId: UUID; snapshot: LocalSnapshot }> = [];
  const catalog = await database.glyphCatalog.toArray();
  const samples = await database.glyphSamples.toArray();
  const compositions = await database.compositionSamples.toArray();
  const sessions = await database.collectionSessions.toArray();
  const renderProjects = await database.renderProjects.toArray();
  const fontProjects = await database.fontProjects.toArray();

  for (const record of catalog) {
    result.push({ entityType: "glyphCatalog", entityId: record.id, snapshot: { entity: record as unknown as Record<string, unknown>, strokePayload: null } });
  }
  for (const record of samples) {
    result.push({
      entityType: "glyphSample",
      entityId: record.id,
      snapshot: {
        entity: record as unknown as Record<string, unknown>,
        strokePayload: await database.strokePayloads.get(record.strokePayloadId) as unknown as Record<string, unknown> | undefined ?? null,
      },
    });
  }
  for (const record of compositions) {
    result.push({
      entityType: "compositionSample",
      entityId: record.id,
      snapshot: {
        entity: record as unknown as Record<string, unknown>,
        strokePayload: await database.strokePayloads.get(record.strokePayloadId) as unknown as Record<string, unknown> | undefined ?? null,
      },
    });
  }
  for (const record of sessions) {
    result.push({ entityType: "collectionSession", entityId: record.id, snapshot: { entity: record as unknown as Record<string, unknown>, strokePayload: null } });
  }
  for (const record of renderProjects) {
    result.push({ entityType: "renderProject", entityId: record.id, snapshot: { entity: record as unknown as Record<string, unknown>, strokePayload: null } });
  }
  for (const record of fontProjects) {
    result.push({ entityType: "fontProject", entityId: record.id, snapshot: { entity: record as unknown as Record<string, unknown>, strokePayload: null } });
  }

  return result;
}

async function ensureCloudProject(client: SupabaseClient<any>, ownerId: UUID): Promise<CloudSyncProject> {
  const existing = await client.from("sync_projects").select("id,name").limit(1).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return existing.data as CloudSyncProject;

  const inserted = await client
    .from("sync_projects")
    .insert({ id: createUuid(), owner_id: ownerId, name: "MyHandwriting" })
    .select("id,name")
    .single();

  if (!inserted.error && inserted.data) return inserted.data as CloudSyncProject;

  const raced = await client.from("sync_projects").select("id,name").limit(1).maybeSingle();
  if (!raced.error && raced.data) return raced.data as CloudSyncProject;
  throw inserted.error ?? raced.error ?? new Error("Could not create a Cloud Sync project.");
}

async function fetchCloudEntities(
  client: SupabaseClient<any>,
  projectId: UUID,
): Promise<CloudEntityRow[]> {
  const rows: CloudEntityRow[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client
      .from("sync_entities")
      .select("project_id,owner_id,entity_type,entity_id,revision,metadata,payload_path,deleted_at,updated_at")
      .eq("project_id", projectId)
      .order("updated_at", { ascending: true })
      .order("entity_id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;
    const page = (data ?? []) as CloudEntityRow[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

async function downloadStrokePayload(
  client: SupabaseClient<any>,
  path: string,
): Promise<Record<string, unknown>> {
  const { data, error } = await client.storage.from(CLOUD_SYNC_BUCKET).download(path);
  if (error) throw error;
  return JSON.parse(await data.text()) as Record<string, unknown>;
}

async function writeRemoteEntityLocally(
  client: SupabaseClient<any>,
  row: CloudEntityRow,
  database: MyHandwritingDatabase,
  downloadedPayload?: Record<string, unknown> | null,
): Promise<void> {
  if (row.deleted_at) {
    if (row.entity_type === "glyphSample" && row.metadata) {
      await database.glyphSamples.put({
        ...(row.metadata as unknown as GlyphSample),
        status: "deleted",
        deletedAt: row.deleted_at,
        revision: row.revision,
      });
    } else if (row.entity_type === "glyphSample") {
      await database.transaction("rw", database.glyphSamples, database.strokePayloads, async () => {
        await database.strokePayloads.where("sampleId").equals(row.entity_id).delete();
        await database.glyphSamples.delete(row.entity_id);
      });
    } else if (row.entity_type === "compositionSample") {
      await database.transaction("rw", database.compositionSamples, database.strokePayloads, async () => {
        await database.strokePayloads.where("sampleId").equals(row.entity_id).delete();
        await database.compositionSamples.delete(row.entity_id);
      });
    } else {
      await getTable(database, row.entity_type).delete(row.entity_id);
    }
  } else if (!row.metadata) {
    throw new Error("The remote entity metadata is missing.");
  } else {
    const record = { ...row.metadata, revision: row.revision };
    switch (row.entity_type) {
      case "glyphCatalog":
        await database.glyphCatalog.put(record as unknown as GlyphCatalog);
        break;
      case "glyphSample": {
        let payload = downloadedPayload ?? null;
        if (!payload && row.payload_path) {
          payload = await downloadStrokePayload(client, row.payload_path);
        }
        if (payload) {
          await database.transaction("rw", database.glyphSamples, database.strokePayloads, async () => {
            await database.glyphSamples.put(record as unknown as GlyphSample);
            await database.strokePayloads.put(payload as never);
          });
        } else {
          await database.glyphSamples.put(record as unknown as GlyphSample);
        }
        break;
      }
      case "compositionSample": {
        let payload = downloadedPayload ?? null;
        if (!payload && row.payload_path) {
          payload = await downloadStrokePayload(client, row.payload_path);
        }
        if (payload) {
          await database.transaction("rw", database.compositionSamples, database.strokePayloads, async () => {
            await database.compositionSamples.put(record as never);
            await database.strokePayloads.put(payload as never);
          });
        } else {
          await database.compositionSamples.put(record as never);
        }
        break;
      }
      case "collectionSession":
        await database.collectionSessions.put(record as never);
        break;
      case "renderProject":
        await database.renderProjects.put(record as never);
        break;
      case "fontProject":
        await database.fontProjects.put(record as never);
        break;
    }
  }

  const snapshot = await readLocalSnapshot(row.entity_type, row.entity_id, database);
  await saveSyncMetadata(syncRevisionKey(row.entity_type, row.entity_id), row.revision, database);
  await saveSyncMetadata(syncFingerprintKey(row.entity_type, row.entity_id), snapshotFingerprint(snapshot), database);
}

async function pullRemoteChanges(
  client: SupabaseClient<any>,
  projectId: UUID,
  database: MyHandwritingDatabase,
): Promise<Map<string, CloudEntityRow>> {
  const rows = await fetchCloudEntities(client, projectId);
  const queued = await database.syncOutbox.toArray();
  const blocked = new Set(
    queued
      .filter((item) => ["pending", "processing", "failed", "conflict"].includes(item.status))
      .map((item) => entityKey(item.entityType, item.entityId)),
  );

  for (const row of rows) {
    const key = entityKey(row.entity_type, row.entity_id);
    if (blocked.has(key)) continue;

    const local = await readLocalSnapshot(row.entity_type, row.entity_id, database);
    const baseline = await database.syncMetadata.get(syncFingerprintKey(row.entity_type, row.entity_id));
    const localFingerprint = snapshotFingerprint(local);

    if (baseline && baseline.value !== localFingerprint) continue;

    const knownRevision = await database.syncMetadata.get(syncRevisionKey(row.entity_type, row.entity_id));
    const lastRevision = typeof knownRevision?.value === "number" ? knownRevision.value : 0;
    if (!local || row.revision > lastRevision || (row.deleted_at && local.entity)) {
      await writeRemoteEntityLocally(client, row, database);
    }
  }

  return new Map(rows.map((row) => [entityKey(row.entity_type, row.entity_id), row]));
}

async function enqueueLocalChanges(
  remoteRows: Map<string, CloudEntityRow>,
  database: MyHandwritingDatabase,
): Promise<void> {
  const snapshots = await listLocalSnapshots(database);
  const localKeys = new Set(snapshots.map((entry) => entityKey(entry.entityType, entry.entityId)));
  const queued = await database.syncOutbox.toArray();
  const active = new Set(
    queued
      .filter((item) => ["pending", "processing", "failed", "conflict"].includes(item.status))
      .map((item) => entityKey(item.entityType, item.entityId)),
  );

  for (const entry of snapshots) {
    const key = entityKey(entry.entityType, entry.entityId);
    if (active.has(key)) continue;

    const remote = remoteRows.get(key);
    const baseline = await database.syncMetadata.get(syncFingerprintKey(entry.entityType, entry.entityId));
    const currentFingerprint = snapshotFingerprint(entry.snapshot);

    if (!remote) {
      const isDeleted = entry.entityType === "glyphSample" && entry.snapshot.entity?.status === "deleted";
      await enqueueSyncOperation({
        entityType: entry.entityType,
        entityId: entry.entityId,
        operation: isDeleted ? "delete" : "create",
        baseRevision: 0,
        payloadRef: typeof entry.snapshot.entity?.strokePayloadId === "string" ? entry.snapshot.entity.strokePayloadId : null,
        snapshot: {
          metadata: entry.snapshot.entity ? revisionless(entry.snapshot.entity) : null,
          strokePayload: entry.snapshot.strokePayload,
        },
      }, database);
      continue;
    }

    if (baseline && baseline.value !== currentFingerprint && !remote.deleted_at) {
      const revisionRecord = await database.syncMetadata.get(syncRevisionKey(entry.entityType, entry.entityId));
      const baseRevision = typeof revisionRecord?.value === "number" ? revisionRecord.value : 0;
      const isDeleted = entry.entityType === "glyphSample" && entry.snapshot.entity?.status === "deleted";
      await enqueueSyncOperation({
        entityType: entry.entityType,
        entityId: entry.entityId,
        operation: isDeleted ? "delete" : "update",
        baseRevision,
        payloadRef: typeof entry.snapshot.entity?.strokePayloadId === "string" ? entry.snapshot.entity.strokePayloadId : null,
        snapshot: {
          metadata: entry.snapshot.entity ? revisionless(entry.snapshot.entity) : null,
          strokePayload: entry.snapshot.strokePayload,
        },
      }, database);
    }
  }

  const fingerprints = await database.syncMetadata.toArray();
  for (const record of fingerprints) {
    if (!record.key.startsWith("sync.fingerprint.")) continue;
    const suffix = record.key.slice("sync.fingerprint.".length);
    const split = suffix.indexOf(".");
    if (split < 0) continue;
    const type = suffix.slice(0, split) as SyncEntityType;
    const id = suffix.slice(split + 1);
    const key = entityKey(type, id);
    if (localKeys.has(key) || active.has(key)) continue;

    const remote = remoteRows.get(key);
    if (!remote || remote.deleted_at) continue;
    const revisionRecord = await database.syncMetadata.get(syncRevisionKey(type, id));
    const baseRevision = typeof revisionRecord?.value === "number" ? revisionRecord.value : 0;
    await enqueueSyncOperation({
      entityType: type,
      entityId: id,
      operation: "delete",
      baseRevision,
      snapshot: null,
    }, database);
  }
}

async function updateLocalRevision(
  entityType: SyncEntityType,
  entityId: UUID,
  revision: number,
  database: MyHandwritingDatabase,
): Promise<void> {
  const table = getTable(database, entityType);
  const current = await table.get(entityId) as unknown as Record<string, unknown> | undefined;
  if (!current) return;
  await table.put({ ...current, revision } as never);
}

async function createConflict(
  client: SupabaseClient<any>,
  item: SyncOutbox,
  localSnapshot: LocalSnapshot | null,
  result: ApplyOperationResult,
  attemptedPayloadPath: string | null,
  database: MyHandwritingDatabase,
): Promise<void> {
  const existing = await database.syncConflicts
    .where("entityId")
    .equals(item.entityId)
    .filter((entry) => entry.entityType === item.entityType && entry.operationId === item.operationId)
    .first();
  if (existing) return;

  let remotePayload: Record<string, unknown> | null = null;
  if (result.remote_payload_path) {
    remotePayload = await downloadStrokePayload(client, result.remote_payload_path);
  }

  const conflict: SyncConflictRecord = {
    id: createUuid(),
    operationId: item.operationId,
    entityType: item.entityType,
    entityId: item.entityId,
    baseRevision: item.baseRevision,
    remoteRevision: result.server_revision,
    localSnapshot: localSnapshot as unknown as Record<string, unknown> | null,
    remoteSnapshot: {
      metadata: result.remote_metadata,
      payloadPath: result.remote_payload_path,
      payload: remotePayload,
      deletedAt: result.remote_deleted_at ?? null,
    },
    localPayloadPath: attemptedPayloadPath,
    createdAt: createIsoTimestamp(),
  };
  await database.syncConflicts.put(conflict);
  await saveSyncMetadata(syncRevisionKey(item.entityType, item.entityId), result.server_revision, database);
}

async function sendOutboxItem(
  client: SupabaseClient<any>,
  projectId: UUID,
  ownerId: UUID,
  item: SyncOutbox,
  database: MyHandwritingDatabase,
): Promise<void> {
  let snapshot: SyncOperationSnapshot | null;
  if (item.snapshotCaptured) {
    snapshot = item.snapshot ?? null;
  } else {
    const current = await readLocalSnapshot(item.entityType, item.entityId, database);
    snapshot = current
      ? {
          metadata: current.entity ? revisionless(current.entity) : null,
          strokePayload: current.strokePayload,
        }
      : null;
    await database.syncOutbox.update(item.id, {
      snapshotCaptured: true,
      snapshot,
    });
  }

  const localSnapshot: LocalSnapshot | null = snapshot
    ? {
        entity: snapshot.metadata ? revisionless(snapshot.metadata) : null,
        strokePayload: snapshot.strokePayload,
      }
    : null;

  if (item.operation !== "delete" && !snapshot?.metadata) {
    throw new Error("LOCAL_ENTITY_MISSING");
  }

  let payloadPath: string | null = null;
  if (
    (item.entityType === "glyphSample" || item.entityType === "compositionSample") &&
    item.operation !== "delete" &&
    typeof snapshot?.metadata?.strokePayloadId === "string" &&
    !snapshot.strokePayload
  ) {
    throw new Error("LOCAL_STROKE_PAYLOAD_MISSING");
  }

  if (
    (item.entityType === "glyphSample" || item.entityType === "compositionSample") &&
    item.operation !== "delete" &&
    snapshot?.strokePayload
  ) {
    const path = `${ownerId}/${projectId}/${item.entityId}/${item.baseRevision + 1}/${item.operationId}.json`;
    const blob = new Blob([JSON.stringify(snapshot.strokePayload)], { type: "application/json" });
    const { error } = await client.storage.from(CLOUD_SYNC_BUCKET).upload(path, blob, {
      cacheControl: "3600",
      contentType: "application/json",
      upsert: true,
    });
    if (error) throw error;
    payloadPath = path;
  }

  const { data, error } = await client.rpc("apply_cloud_sync_operation", {
    p_operation_id: item.operationId,
    p_project_id: projectId,
    p_entity_type: item.entityType,
    p_entity_id: item.entityId,
    p_operation: item.operation,
    p_base_revision: item.baseRevision,
    p_metadata: snapshot?.metadata ?? null,
    p_payload_path: payloadPath,
  });
  if (error) throw error;

  const result = data as ApplyOperationResult;
  if (result.status === "conflict") {
    await createConflict(client, item, localSnapshot, result, payloadPath, database);
    if (payloadPath) {
      const { error: cleanupError } = await client.storage.from(CLOUD_SYNC_BUCKET).remove([payloadPath]);
      if (cleanupError) throw cleanupError;
    }
    await database.syncOutbox.update(item.id, {
      status: "conflict",
      lastErrorCode: "REVISION_CONFLICT",
    });
    return;
  }
  if (result.status !== "applied" || !Number.isSafeInteger(result.server_revision)) {
    throw new Error("INVALID_SYNC_RESPONSE");
  }

  await cleanupEntityPayloads(
    client,
    ownerId,
    projectId,
    item.entityId,
    payloadPath,
  );

  const currentSnapshot = await readLocalSnapshot(item.entityType, item.entityId, database);
  if (snapshotFingerprint(currentSnapshot) === snapshotFingerprint(localSnapshot)) {
    await updateLocalRevision(item.entityType, item.entityId, result.server_revision, database);
  }

  await database.syncOutbox.update(item.id, { status: "synced", lastErrorCode: null });
  await saveSyncMetadata(
    syncRevisionKey(item.entityType, item.entityId),
    result.server_revision,
    database,
  );
  await saveSyncMetadata(
    syncFingerprintKey(item.entityType, item.entityId),
    snapshotFingerprint(localSnapshot),
    database,
  );
}

export async function syncNow(
  client: SupabaseClient<any>,
  database: MyHandwritingDatabase = localDatabase,
): Promise<void> {
  if (!(await isSyncEnabled(database))) {
    throw new Error("Cloud Sync is disabled on this device.");
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new Error("OFFLINE");
  }

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error("AUTH_REQUIRED");

  const linkedAccount = await database.syncMetadata.get("sync.accountId");
  if (typeof linkedAccount?.value === "string" && linkedAccount.value !== userData.user.id) {
    throw new Error("ACCOUNT_MISMATCH");
  }
  if (!linkedAccount) {
    await saveSyncMetadata("sync.accountId", userData.user.id, database);
  }

  const project = await ensureCloudProject(client, userData.user.id);
  const remoteRows = await pullRemoteChanges(client, project.id, database);
  await enqueueLocalChanges(remoteRows, database);

  const now = Date.now();
  const items = (await database.syncOutbox.toArray())
    .filter((item) =>
      (item.status === "pending" || item.status === "failed" || item.status === "processing") &&
      Date.parse(item.nextAttemptAt) <= now
    )
    .sort((a, b) => {
      if (a.entityType === b.entityType && a.entityId === b.entityId) {
        return a.baseRevision - b.baseRevision || a.createdAt.localeCompare(b.createdAt);
      }
      return a.createdAt.localeCompare(b.createdAt);
    });

  const blockedEntities = new Set<string>();
  let partialFailures = 0;
  for (const item of items) {
    const key = entityKey(item.entityType, item.entityId);
    if (blockedEntities.has(key)) continue;

    const conflict = await database.syncConflicts
      .where("entityId")
      .equals(item.entityId)
      .filter((entry) => entry.entityType === item.entityType)
      .first();
    if (conflict) {
      blockedEntities.add(key);
      continue;
    }

    await database.syncOutbox.update(item.id, { status: "processing" });
    try {
      await sendOutboxItem(client, project.id, userData.user.id, item, database);
    } catch (error) {
      partialFailures += 1;
      const retryCount = item.retryCount + 1;
      await database.syncOutbox.update(item.id, {
        retryCount,
        nextAttemptAt: calculateNextAttemptAt(retryCount),
        status: "failed",
        lastErrorCode: error instanceof Error ? error.name || "SYNC_FAILED" : "SYNC_FAILED",
      });
    }

    const refreshed = await database.syncOutbox.get(item.id);
    if (refreshed && refreshed.status !== "synced") blockedEntities.add(key);
  }

  const latestRows = await fetchCloudEntities(client, project.id);
  const queue = await database.syncOutbox.toArray();
  const active = new Set(
    queue
      .filter((item) => ["pending", "processing", "failed", "conflict"].includes(item.status))
      .map((item) => entityKey(item.entityType, item.entityId)),
  );
  for (const row of latestRows) {
    if (active.has(entityKey(row.entity_type, row.entity_id))) continue;
    const baseline = await database.syncMetadata.get(syncFingerprintKey(row.entity_type, row.entity_id));
    const local = await readLocalSnapshot(row.entity_type, row.entity_id, database);
    if (baseline && baseline.value !== snapshotFingerprint(local)) continue;
    const known = await database.syncMetadata.get(syncRevisionKey(row.entity_type, row.entity_id));
    const version = typeof known?.value === "number" ? known.value : 0;
    if (!local || row.revision > version || (row.deleted_at && local.entity)) {
      await writeRemoteEntityLocally(client, row, database);
    }
  }

  await saveSyncMetadata(SYNC_LAST_SYNCED_KEY, createIsoTimestamp(), database);
  if (partialFailures > 0) {
    throw new Error("PARTIAL_SYNC_FAILURE");
  }
}

export async function resolveSyncConflict(
  client: SupabaseClient<any>,
  conflictId: UUID,
  choice: "local" | "cloud",
  database: MyHandwritingDatabase = localDatabase,
): Promise<void> {
  const conflict = await database.syncConflicts.get(conflictId);
  if (!conflict) throw new Error("SYNC_CONFLICT_NOT_FOUND");

  if (conflict.localPayloadPath) {
    try {
      const { data } = await client.auth.getUser();
      if (data.user) {
        await client.storage.from(CLOUD_SYNC_BUCKET).remove([conflict.localPayloadPath]);
      }
    } catch {
      // Local conflict snapshots remain available even when orphan cleanup is offline.
    }
  }

  const queued = await database.syncOutbox.toArray();
  for (const item of queued) {
    if (item.entityType === conflict.entityType && item.entityId === conflict.entityId &&
      ["pending", "failed", "processing", "conflict"].includes(item.status)) {
      await database.syncOutbox.update(item.id, { status: "synced", lastErrorCode: null });
    }
  }

  if (choice === "cloud") {
    const remote = conflict.remoteSnapshot ?? {};
    const metadata = remote.metadata as Record<string, unknown> | null;
    const row: CloudEntityRow = {
      project_id: "",
      owner_id: "",
      entity_type: conflict.entityType,
      entity_id: conflict.entityId,
      revision: conflict.remoteRevision,
      metadata,
      payload_path: typeof remote.payloadPath === "string" ? remote.payloadPath : null,
      deleted_at: typeof remote.deletedAt === "string" ? remote.deletedAt : null,
      updated_at: createIsoTimestamp(),
    };
    await writeRemoteEntityLocally(client, row, database, remote.payload as Record<string, unknown> | null);
  } else {
    const snapshot = await readLocalSnapshot(conflict.entityType, conflict.entityId, database);
    const isSampleDeleted = conflict.entityType === "glyphSample" && snapshot?.entity?.status === "deleted";
    const isMissing = !snapshot?.entity;
    await enqueueSyncOperation({
      entityType: conflict.entityType,
      entityId: conflict.entityId,
      operation: isMissing || isSampleDeleted ? "delete" : "update",
      baseRevision: conflict.remoteRevision,
      payloadRef: typeof snapshot?.entity?.strokePayloadId === "string" ? snapshot.entity.strokePayloadId : null,
    }, database);
  }

  await database.syncConflicts.delete(conflictId);
}

async function listStorageFiles(
  client: SupabaseClient<any>,
  prefix: string,
): Promise<string[]> {
  const paths: string[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.storage
      .from(CLOUD_SYNC_BUCKET)
      .list(prefix, { limit: pageSize, offset });

    if (error) throw error;
    const page = data ?? [];
    for (const entry of page) {
      const path = `${prefix}/${entry.name}`;
      if (entry.id) {
        paths.push(path);
      } else {
        paths.push(...await listStorageFiles(client, path));
      }
    }
    if (page.length < pageSize) break;
  }
  return paths;
}

async function cleanupEntityPayloads(
  client: SupabaseClient<any>,
  ownerId: UUID,
  projectId: UUID,
  entityId: UUID,
  keepPath: string | null,
): Promise<void> {
  const prefix = `${ownerId}/${projectId}/${entityId}`;
  const paths = await listStorageFiles(client, prefix);
  const remove = paths.filter((path) => path !== keepPath);
  for (let index = 0; index < remove.length; index += 100) {
    const { error } = await client.storage.from(CLOUD_SYNC_BUCKET).remove(remove.slice(index, index + 100));
    if (error) throw error;
  }
}

export async function deleteCloudSyncData(
  client: SupabaseClient<any>,
  database: MyHandwritingDatabase = localDatabase,
): Promise<void> {
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error("AUTH_REQUIRED");

  const linkedAccount = await database.syncMetadata.get("sync.accountId");
  if (typeof linkedAccount?.value === "string" && linkedAccount.value !== userData.user.id) {
    throw new Error("ACCOUNT_MISMATCH");
  }

  const paths = await listStorageFiles(client, userData.user.id);
  for (let index = 0; index < paths.length; index += 100) {
    const { error } = await client.storage.from(CLOUD_SYNC_BUCKET).remove(paths.slice(index, index + 100));
    if (error) throw error;
  }

  const project = await client.from("sync_projects").select("id").limit(1).maybeSingle();
  if (project.error) throw project.error;
  if (project.data?.id) {
    const { error } = await client.from("sync_projects").delete().eq("id", project.data.id);
    if (error) throw error;
  }

  await setSyncEnabled(false, database);
  await database.syncOutbox.clear();
  await database.syncConflicts.clear();
  const metadata = await database.syncMetadata.toArray();
  const keys = metadata.filter((record) => record.key.startsWith("sync.")).map((record) => record.key);
  await database.syncMetadata.bulkDelete(keys);
}

export async function enableCloudSync(
  client: SupabaseClient<any>,
  database: MyHandwritingDatabase = localDatabase,
): Promise<void> {
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("AUTH_REQUIRED");

  const linkedAccount = await database.syncMetadata.get("sync.accountId");
  if (typeof linkedAccount?.value === "string" && linkedAccount.value !== data.user.id) {
    throw new Error("ACCOUNT_MISMATCH");
  }

  await saveSyncMetadata("sync.accountId", data.user.id, database);
  await setSyncEnabled(true, database);
  await syncNow(client, database);
}

export async function disableCloudSync(
  database: MyHandwritingDatabase = localDatabase,
): Promise<void> {
  await setSyncEnabled(false, database);
}

export { getSyncQueueSummary };
