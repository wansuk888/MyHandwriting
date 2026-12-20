import type {
  CollectionSession,
  CompositionSample,
  FontProject,
  GlyphCatalog,
  GlyphSample,
  RenderProject,
  StrokePayload,
  UUID,
} from "../glyphs/glyph-types";
import { DATABASE_SCHEMA_VERSION, localDatabase, type MyHandwritingDatabase } from "../storage/db";
import { createUuid } from "../storage/id";
import { validateStrokePayload } from "../storage/repositories/stroke-validation";

export const BACKUP_FORMAT_VERSION = 1;
export const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
export const BACKUP_MIME_TYPE = "application/zip";

const DATA_PATHS = [
  "data/glyph-catalog.json",
  "data/glyph-samples.json",
  "data/stroke-payloads.json",
  "data/composition-samples.json",
  "data/collection-sessions.json",
  "data/render-projects.json",
  "data/font-projects.json",
  "settings/preferences.json",
] as const;

type DataPath = (typeof DATA_PATHS)[number];
export type ImportPolicy = "skip-existing" | "duplicate-as-new" | "replace";

export interface BackupPreferences {
  theme: "light" | "dark" | "system";
}

export interface BackupManifest {
  formatVersion: number;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  checksumAlgorithm: "SHA-256";
  files: Array<{ path: DataPath; size: number; sha256: string }>;
  counts: {
    glyphCatalog: number;
    glyphSamples: number;
    strokePayloads: number;
    compositionSamples: number;
    collectionSessions: number;
    renderProjects: number;
    fontProjects: number;
  };
}

interface BackupData {
  glyphCatalog: GlyphCatalog[];
  glyphSamples: GlyphSample[];
  strokePayloads: StrokePayload[];
  compositionSamples: CompositionSample[];
  collectionSessions: CollectionSession[];
  renderProjects: RenderProject[];
  fontProjects: FontProject[];
  preferences: BackupPreferences;
}

export interface BackupInspection {
  manifest: BackupManifest;
  counts: BackupManifest["counts"];
  conflicts: {
    glyphCatalog: number;
    glyphSamples: number;
    compositionSamples: number;
    collectionSessions: number;
    renderProjects: number;
    fontProjects: number;
    codePoint: number;
    total: number;
  };
  fileName: string;
  size: number;
}

export interface ImportResult {
  policy: ImportPolicy;
  added: number;
  replaced: number;
  skipped: number;
  byType: Record<string, { added: number; replaced: number; skipped: number }>;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const EXPECTED_FILES = new Set<string>(["manifest.json", ...DATA_PATHS]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }
  return table;
})();

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function write16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value, true);
}

function write32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, true);
}

export function encodeStoredZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  for (const entry of entries) {
    const nameBytes = new TextEncoder().encode(entry.name);
    if (nameBytes.length > 0xffff || entry.data.length > 0xffffffff) {
      throw new Error("A backup entry exceeds the ZIP format limit.");
    }
    const checksum = crc32(entry.data);
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(localHeader.buffer);
    write32(localView, 0, 0x04034b50);
    write16(localView, 4, 20);
    write16(localView, 6, 0x0800);
    write16(localView, 8, 0);
    write16(localView, 10, dosTime);
    write16(localView, 12, dosDate);
    write32(localView, 14, checksum);
    write32(localView, 18, entry.data.length);
    write32(localView, 22, entry.data.length);
    write16(localView, 26, nameBytes.length);
    write16(localView, 28, 0);
    localHeader.set(nameBytes, 30);
    localParts.push(localHeader, entry.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(centralHeader.buffer);
    write32(centralView, 0, 0x02014b50);
    write16(centralView, 4, 20);
    write16(centralView, 6, 20);
    write16(centralView, 8, 0x0800);
    write16(centralView, 10, 0);
    write16(centralView, 12, dosTime);
    write16(centralView, 14, dosDate);
    write32(centralView, 16, checksum);
    write32(centralView, 20, entry.data.length);
    write32(centralView, 24, entry.data.length);
    write16(centralView, 28, nameBytes.length);
    write16(centralView, 30, 0);
    write16(centralView, 32, 0);
    write16(centralView, 34, 0);
    write16(centralView, 36, 0);
    write32(centralView, 38, 0);
    write32(centralView, 42, localOffset);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);
    localOffset += localHeader.length + entry.data.length;
  }

  const centralDirectory = concatBytes(centralParts);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  write32(endView, 0, 0x06054b50);
  write16(endView, 4, 0);
  write16(endView, 6, 0);
  write16(endView, 8, entries.length);
  write16(endView, 10, entries.length);
  write32(endView, 12, centralDirectory.length);
  write32(endView, 16, localOffset);
  write16(endView, 20, 0);
  return concatBytes([...localParts, centralDirectory, end]);
}

export function decodeStoredZip(bytes: Uint8Array): Map<string, Uint8Array> {
  if (bytes.byteLength > MAX_BACKUP_BYTES) {
    throw new Error("The backup archive exceeds the 100 MB limit.");
  }
  if (bytes.byteLength < 22) {
    throw new Error("The backup file is too small to be a valid ZIP archive.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minimumEnd = Math.max(0, bytes.length - 65_557);
  let endOffset = -1;
  for (let offset = bytes.length - 22; offset >= minimumEnd; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) throw new Error("This is not a valid ZIP backup.");

  const diskNumber = view.getUint16(endOffset + 4, true);
  const directoryDisk = view.getUint16(endOffset + 6, true);
  const diskEntries = view.getUint16(endOffset + 8, true);
  const totalEntries = view.getUint16(endOffset + 10, true);
  const directorySize = view.getUint32(endOffset + 12, true);
  const directoryOffset = view.getUint32(endOffset + 16, true);
  const commentLength = view.getUint16(endOffset + 20, true);
  if (
    diskNumber !== 0 || directoryDisk !== 0 || diskEntries !== totalEntries ||
    totalEntries < 1 || totalEntries > 32 ||
    directoryOffset + directorySize !== endOffset ||
    endOffset + 22 + commentLength !== bytes.length
  ) {
    throw new Error("The ZIP directory is invalid or uses an unsupported multi-disk/ZIP64 layout.");
  }

  const entries = new Map<string, Uint8Array>();
  let cursor = directoryOffset;
  let totalUncompressed = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });

  for (let index = 0; index < totalEntries; index += 1) {
    if (cursor + 46 > endOffset || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error("The ZIP central directory is malformed.");
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const checksum = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const fileCommentLength = view.getUint16(cursor + 32, true);
    const startDisk = view.getUint16(cursor + 34, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const recordEnd = cursor + 46 + nameLength + extraLength + fileCommentLength;
    if (recordEnd > endOffset || startDisk !== 0 || (flags & ~0x0800) !== 0 || method !== 0) {
      throw new Error("This ZIP uses compression, encryption, or flags that are not supported by MyHandwriting backups.");
    }
    if (compressedSize !== uncompressedSize || compressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error("ZIP64 or compressed entries are not supported by this backup reader.");
    }
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    if (
      !EXPECTED_FILES.has(name) || name.startsWith("/") || name.includes("\\") ||
      name.split("/").some((part) => part === ".." || part === ".") || entries.has(name)
    ) {
      throw new Error("The archive contains an unexpected, unsafe, or duplicate file path.");
    }
    if (localOffset + 30 > directoryOffset || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error("A ZIP local file header is missing or invalid.");
    }
    const localFlags = view.getUint16(localOffset + 6, true);
    const localMethod = view.getUint16(localOffset + 8, true);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const localName = decoder.decode(bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength));
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (
      localFlags !== flags || localMethod !== method || localName !== name ||
      dataEnd > directoryOffset ||
      view.getUint32(localOffset + 14, true) !== checksum ||
      view.getUint32(localOffset + 18, true) !== compressedSize ||
      view.getUint32(localOffset + 22, true) !== uncompressedSize
    ) {
      throw new Error("A ZIP entry header does not match its directory record.");
    }
    const data = bytes.slice(dataStart, dataEnd);
    if (crc32(data) !== checksum) throw new Error(`ZIP integrity check failed for ${name}.`);
    totalUncompressed += data.length;
    if (totalUncompressed > MAX_BACKUP_BYTES) throw new Error("The uncompressed backup exceeds the 100 MB limit.");
    entries.set(name, data);
    cursor = recordEnd;
  }

  if (cursor !== directoryOffset + directorySize) {
    throw new Error("The ZIP central directory contains unexpected trailing data.");
  }
  return entries;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireArray<T>(value: unknown, label: string): T[] {
  if (!Array.isArray(value)) throw new Error(`Backup file ${label} must contain an array.`);
  return value as T[];
}

function requireUuid(value: unknown, label: string): asserts value is UUID {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new Error(`Backup contains an invalid UUID in ${label}.`);
  }
}

function ensureUniqueIds(records: Array<{ id: UUID }>, label: string): void {
  const seen = new Set<string>();
  for (const record of records) {
    requireUuid(record.id, label);
    if (seen.has(record.id)) throw new Error(`Backup contains duplicate IDs in ${label}.`);
    seen.add(record.id);
  }
}

async function sha256(bytes: Uint8Array): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure SHA-256 verification is unavailable in this browser context.");
  }
  const copy = new Uint8Array(bytes);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function parseJson<T>(bytes: Uint8Array, path: string): T {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as T;
  } catch {
    throw new Error(`Backup file ${path} is not valid UTF-8 JSON.`);
  }
}

function parseBackupData(entries: Map<string, Uint8Array>, manifest: BackupManifest): BackupData {
  const byPath = new Map(manifest.files.map((file) => [file.path, file]));
  for (const path of DATA_PATHS) {
    if (!entries.has(path) || !byPath.has(path)) throw new Error(`Backup is missing required file ${path}.`);
  }

  const data: BackupData = {
    glyphCatalog: requireArray<GlyphCatalog>(parseJson(entries.get("data/glyph-catalog.json")!, "data/glyph-catalog.json"), "glyph-catalog"),
    glyphSamples: requireArray<GlyphSample>(parseJson(entries.get("data/glyph-samples.json")!, "data/glyph-samples.json"), "glyph-samples"),
    strokePayloads: requireArray<StrokePayload>(parseJson(entries.get("data/stroke-payloads.json")!, "data/stroke-payloads.json"), "stroke-payloads"),
    compositionSamples: requireArray<CompositionSample>(parseJson(entries.get("data/composition-samples.json")!, "data/composition-samples.json"), "composition-samples"),
    collectionSessions: requireArray<CollectionSession>(parseJson(entries.get("data/collection-sessions.json")!, "data/collection-sessions.json"), "collection-sessions"),
    renderProjects: requireArray<RenderProject>(parseJson(entries.get("data/render-projects.json")!, "data/render-projects.json"), "render-projects"),
    fontProjects: requireArray<FontProject>(parseJson(entries.get("data/font-projects.json")!, "data/font-projects.json"), "font-projects"),
    preferences: parseJson(entries.get("settings/preferences.json")!, "settings/preferences.json"),
  };

  ensureUniqueIds(data.glyphCatalog, "glyph catalog");
  ensureUniqueIds(data.glyphSamples, "glyph samples");
  ensureUniqueIds(data.strokePayloads, "stroke payloads");
  ensureUniqueIds(data.compositionSamples, "composition samples");
  ensureUniqueIds(data.collectionSessions, "collection sessions");
  ensureUniqueIds(data.renderProjects, "render projects");
  ensureUniqueIds(data.fontProjects, "font projects");

  const glyphByCodePoint = new Set<string>();
  for (const glyph of data.glyphCatalog) {
    if (!isRecord(glyph) || typeof glyph.codePoint !== "string" || !glyph.codePoint || typeof glyph.character !== "string") {
      throw new Error("Backup contains an invalid glyph catalog record.");
    }
    if (glyphByCodePoint.has(glyph.codePoint)) throw new Error("Backup contains duplicate glyph code points.");
    glyphByCodePoint.add(glyph.codePoint);
  }

  const payloadById = new Map(data.strokePayloads.map((payload) => [payload.id, payload]));
  const payloadOwnerIds = new Set<string>();
  for (const payload of data.strokePayloads) {
    requireUuid(payload.sampleId, "stroke payload sampleId");
    validateStrokePayload(payload);
    if (payloadOwnerIds.has(payload.sampleId)) throw new Error("Backup contains multiple stroke payloads for one sample.");
    payloadOwnerIds.add(payload.sampleId);
  }

  const sampleIds = new Set(data.glyphSamples.map((sample) => sample.id));
  const compositionIds = new Set(data.compositionSamples.map((composition) => composition.id));
  const catalogIds = new Set(data.glyphCatalog.map((glyph) => glyph.id));
  for (const sample of data.glyphSamples) {
    requireUuid(sample.glyphId, "glyph sample glyphId");
    requireUuid(sample.strokePayloadId, "glyph sample strokePayloadId");
    if (!catalogIds.has(sample.glyphId)) throw new Error("A glyph sample references a missing catalog record.");
    const payload = payloadById.get(sample.strokePayloadId);
    if (!payload || payload.sampleId !== sample.id) throw new Error("A glyph sample is missing its matching stroke payload.");
  }
  for (const composition of data.compositionSamples) {
    requireUuid(composition.strokePayloadId, "composition strokePayloadId");
    if (!Array.isArray(composition.sampleIds)) throw new Error("A composition has an invalid sampleIds list.");
    if (!composition.sampleIds.every((id) => sampleIds.has(id))) {
      throw new Error("A composition references a missing glyph sample.");
    }
    const payload = payloadById.get(composition.strokePayloadId);
    if (!payload || payload.sampleId !== composition.id) throw new Error("A composition is missing its matching stroke payload.");
  }
  for (const payload of data.strokePayloads) {
    if (!sampleIds.has(payload.sampleId) && !compositionIds.has(payload.sampleId)) {
      throw new Error("Backup contains an orphaned stroke payload.");
    }
  }
  for (const project of data.renderProjects) {
    const sampleRefs = project.renderManifest?.sampleIds ?? [];
    if (!Array.isArray(sampleRefs) || !sampleRefs.every((id) => typeof id === "string")) {
      throw new Error("A render project has invalid sample references.");
    }
  }
  for (const project of data.fontProjects) {
    if (!Array.isArray(project.glyphCoverage?.missingGlyphIds)) {
      throw new Error("A font project has invalid glyph coverage metadata.");
    }
  }
  if (!isRecord(data.preferences) || !["light", "dark", "system"].includes(String(data.preferences.theme))) {
    throw new Error("Backup preferences contain an unsupported theme value.");
  }

  const actualCounts = {
    glyphCatalog: data.glyphCatalog.length,
    glyphSamples: data.glyphSamples.length,
    strokePayloads: data.strokePayloads.length,
    compositionSamples: data.compositionSamples.length,
    collectionSessions: data.collectionSessions.length,
    renderProjects: data.renderProjects.length,
    fontProjects: data.fontProjects.length,
  };
  for (const [key, actual] of Object.entries(actualCounts)) {
    if (manifest.counts[key as keyof typeof actualCounts] !== actual) {
      throw new Error(`Backup manifest count mismatch for ${key}.`);
    }
  }
  return data;
}

async function loadBackup(file: Blob): Promise<{ manifest: BackupManifest; data: BackupData }> {
  if (file.size <= 0 || file.size > MAX_BACKUP_BYTES) {
    throw new Error("Choose a non-empty backup ZIP that is no larger than 100 MB.");
  }
  const entries = decodeStoredZip(new Uint8Array(await file.arrayBuffer()));
  const manifestBytes = entries.get("manifest.json");
  if (!manifestBytes) throw new Error("The backup manifest is missing.");
  const manifestValue = parseJson<unknown>(manifestBytes, "manifest.json");
  if (!isRecord(manifestValue)) throw new Error("The backup manifest is invalid.");
  const manifest = manifestValue as unknown as BackupManifest;
  if (
    manifest.formatVersion !== BACKUP_FORMAT_VERSION ||
    manifest.schemaVersion !== DATABASE_SCHEMA_VERSION ||
    typeof manifest.appVersion !== "string" ||
    typeof manifest.exportedAt !== "string" ||
    manifest.checksumAlgorithm !== "SHA-256" ||
    !Array.isArray(manifest.files) ||
    !isRecord(manifest.counts)
  ) {
    throw new Error("This backup format or database schema version is not supported by this app version.");
  }
  if (manifest.files.length !== DATA_PATHS.length) throw new Error("The backup manifest has an unexpected file list.");
  const declared = new Set<string>();
  for (const item of manifest.files) {
    if (!isRecord(item) || !DATA_PATHS.includes(item.path as DataPath) || declared.has(item.path)) {
      throw new Error("The backup manifest contains an unknown or duplicate file entry.");
    }
    declared.add(item.path);
    const bytes = entries.get(item.path);
    if (!bytes || item.size !== bytes.length || typeof item.sha256 !== "string") {
      throw new Error(`Backup file size or metadata mismatch for ${item.path}.`);
    }
    if ((await sha256(bytes)) !== item.sha256.toLowerCase()) {
      throw new Error(`SHA-256 checksum mismatch for ${item.path}.`);
    }
  }
  if (entries.size !== DATA_PATHS.length + 1) throw new Error("The archive contains files not declared in the backup manifest.");
  return { manifest, data: parseBackupData(entries, manifest) };
}

function jsonBytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value, null, 2) + "\n");
}

export async function createBackupBlob(
  database: MyHandwritingDatabase = localDatabase,
  preferences: BackupPreferences = { theme: "system" },
  appVersion = "0.1.0",
): Promise<Blob> {
  const [
    glyphCatalog, glyphSamples, strokePayloads, compositionSamples,
    collectionSessions, renderProjects, fontProjects,
  ] = await database.transaction(
    "r",
    [
      database.glyphCatalog,
      database.glyphSamples,
      database.strokePayloads,
      database.compositionSamples,
      database.collectionSessions,
      database.renderProjects,
      database.fontProjects,
    ],
    async () => Promise.all([
      database.glyphCatalog.toArray(),
      database.glyphSamples.toArray(),
      database.strokePayloads.toArray(),
      database.compositionSamples.toArray(),
      database.collectionSessions.toArray(),
      database.renderProjects.toArray(),
      database.fontProjects.toArray(),
    ]),
  );
  const values: Record<DataPath, unknown> = {
    "data/glyph-catalog.json": glyphCatalog,
    "data/glyph-samples.json": glyphSamples,
    "data/stroke-payloads.json": strokePayloads,
    "data/composition-samples.json": compositionSamples,
    "data/collection-sessions.json": collectionSessions,
    "data/render-projects.json": renderProjects,
    "data/font-projects.json": fontProjects,
    "settings/preferences.json": preferences,
  };
  const entries: ZipEntry[] = [];
  const fileMetadata: BackupManifest["files"] = [];
  let totalBytes = 0;
  for (const path of DATA_PATHS) {
    const bytes = jsonBytes(values[path]);
    totalBytes += bytes.length;
    if (totalBytes > MAX_BACKUP_BYTES) throw new Error("The backup exceeds the 100 MB size limit.");
    entries.push({ name: path, data: bytes });
    fileMetadata.push({ path, size: bytes.length, sha256: await sha256(bytes) });
  }
  const manifest: BackupManifest = {
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: DATABASE_SCHEMA_VERSION,
    appVersion,
    exportedAt: new Date().toISOString(),
    checksumAlgorithm: "SHA-256",
    files: fileMetadata,
    counts: {
      glyphCatalog: glyphCatalog.length,
      glyphSamples: glyphSamples.length,
      strokePayloads: strokePayloads.length,
      compositionSamples: compositionSamples.length,
      collectionSessions: collectionSessions.length,
      renderProjects: renderProjects.length,
      fontProjects: fontProjects.length,
    },
  };
  parseBackupData(new Map(entries.map((entry) => [entry.name, entry.data])), manifest);
  entries.unshift({ name: "manifest.json", data: jsonBytes(manifest) });
  const zip = encodeStoredZip(entries);
  if (zip.length > MAX_BACKUP_BYTES) throw new Error("The backup ZIP exceeds the 100 MB size limit.");
  const buffer = zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer;
  return new Blob([buffer], { type: BACKUP_MIME_TYPE });
}

async function loadExisting(database: MyHandwritingDatabase) {
  const [
    glyphCatalog, glyphSamples, compositionSamples, collectionSessions,
    renderProjects, fontProjects, strokePayloads,
  ] = await Promise.all([
    database.glyphCatalog.toArray(),
    database.glyphSamples.toArray(),
    database.compositionSamples.toArray(),
    database.collectionSessions.toArray(),
    database.renderProjects.toArray(),
    database.fontProjects.toArray(),
    database.strokePayloads.toArray(),
  ]);
  return { glyphCatalog, glyphSamples, compositionSamples, collectionSessions, renderProjects, fontProjects, strokePayloads };
}

function countConflicts(data: BackupData, existing: Awaited<ReturnType<typeof loadExisting>>) {
  const count = <T extends { id: UUID }>(incoming: T[], current: T[]) =>
    incoming.filter((record) => current.some((item) => item.id === record.id)).length;
  const glyphIdConflicts = count(data.glyphCatalog, existing.glyphCatalog);
  const codePointConflicts = data.glyphCatalog.filter((record) =>
    existing.glyphCatalog.some((item) => item.codePoint === record.codePoint && item.id !== record.id),
  ).length;
  const conflicts = {
    glyphCatalog: glyphIdConflicts,
    glyphSamples: count(data.glyphSamples, existing.glyphSamples),
    compositionSamples: count(data.compositionSamples, existing.compositionSamples),
    collectionSessions: count(data.collectionSessions, existing.collectionSessions),
    renderProjects: count(data.renderProjects, existing.renderProjects),
    fontProjects: count(data.fontProjects, existing.fontProjects),
    codePoint: codePointConflicts,
    total: 0,
  };
  conflicts.total = conflicts.glyphCatalog + conflicts.glyphSamples + conflicts.compositionSamples +
    conflicts.collectionSessions + conflicts.renderProjects + conflicts.fontProjects + conflicts.codePoint;
  return conflicts;
}

export async function inspectBackupFile(
  file: Blob & { name?: string },
  database: MyHandwritingDatabase = localDatabase,
): Promise<BackupInspection> {
  const { manifest, data } = await loadBackup(file);
  const existing = await loadExisting(database);
  return {
    manifest,
    counts: manifest.counts,
    conflicts: countConflicts(data, existing),
    fileName: file.name ?? "backup.zip",
    size: file.size,
  };
}

function remapRenderProject(project: RenderProject, id: UUID, sampleIds: Map<UUID, UUID>): RenderProject {
  const manifest = project.renderManifest
    ? {
        ...project.renderManifest,
        sampleIds: project.renderManifest.sampleIds.map((sampleId) => sampleIds.get(sampleId) ?? sampleId),
      }
    : null;
  return { ...project, id, renderManifest: manifest };
}

function remapFontProject(project: FontProject, id: UUID, glyphIds: Map<UUID, UUID>): FontProject {
  return {
    ...project,
    id,
    glyphCoverage: {
      ...project.glyphCoverage,
      missingGlyphIds: project.glyphCoverage.missingGlyphIds.map((glyphId) => glyphIds.get(glyphId) ?? glyphId),
    },
  };
}

function resultCounter() {
  return {
    byType: {} as Record<string, { added: number; replaced: number; skipped: number }>,
    added: 0,
    replaced: 0,
    skipped: 0,
  };
}

export async function importBackupFile(
  file: Blob,
  policy: ImportPolicy,
  database: MyHandwritingDatabase = localDatabase,
): Promise<ImportResult & { preferences: BackupPreferences }> {
  const { data } = await loadBackup(file);
  const counters = resultCounter();
  const mark = (type: string, action: "added" | "replaced" | "skipped") => {
    counters.byType[type] ??= { added: 0, replaced: 0, skipped: 0 };
    counters.byType[type][action] += 1;
    counters[action] += 1;
  };

  await database.transaction(
    "rw",
    [
      database.glyphCatalog,
      database.glyphSamples,
      database.strokePayloads,
      database.compositionSamples,
      database.collectionSessions,
      database.renderProjects,
      database.fontProjects,
    ],
    async () => {
      const existing = await loadExisting(database);
      const existingGlyphById = new Map(existing.glyphCatalog.map((record) => [record.id, record]));
      const existingGlyphByCode = new Map(existing.glyphCatalog.map((record) => [record.codePoint, record]));
      const glyphMap = new Map<UUID, UUID>();
      const catalogWrites: GlyphCatalog[] = [];

      for (const incoming of data.glyphCatalog) {
        const sameId = existingGlyphById.get(incoming.id);
        const sameCode = existingGlyphByCode.get(incoming.codePoint);
        if (
          (sameId && sameCode && sameId.id !== sameCode.id) ||
          (sameId && sameId.codePoint !== incoming.codePoint && !sameCode)
        ) {
          throw new Error(`Cannot safely resolve the glyph ID and code point conflict for ${incoming.codePoint}. No data was imported.`);
        }
        const target = sameId ?? sameCode;
        if (policy === "skip-existing" && target) {
          glyphMap.set(incoming.id, target.id);
          mark("glyphCatalog", "skipped");
          continue;
        }
        if (policy === "duplicate-as-new" && sameCode) {
          glyphMap.set(incoming.id, sameCode.id);
          mark("glyphCatalog", "skipped");
          continue;
        }
        if (policy === "replace" && target) {
          glyphMap.set(incoming.id, target.id);
          catalogWrites.push({ ...incoming, id: target.id });
          mark("glyphCatalog", "replaced");
          continue;
        }
        const targetId = policy === "duplicate-as-new" ? createUuid() : incoming.id;
        glyphMap.set(incoming.id, targetId);
        catalogWrites.push({ ...incoming, id: targetId });
        mark("glyphCatalog", "added");
      }

      const sampleMap = new Map<UUID, UUID>();
      const sampleWrites: GlyphSample[] = [];
      const replacedSampleIds = new Set<UUID>();
      const currentSamples = new Map(existing.glyphSamples.map((record) => [record.id, record]));
      for (const incoming of data.glyphSamples) {
        const current = currentSamples.get(incoming.id);
        if (policy === "skip-existing" && current) {
          sampleMap.set(incoming.id, current.id);
          mark("glyphSamples", "skipped");
          continue;
        }
        const targetId = policy === "duplicate-as-new" ? createUuid() : incoming.id;
        sampleMap.set(incoming.id, targetId);
        if (policy === "replace" && current) replacedSampleIds.add(current.id);
        sampleWrites.push({
          ...incoming,
          id: targetId,
          glyphId: glyphMap.get(incoming.glyphId) ?? incoming.glyphId,
        });
        mark("glyphSamples", current && policy === "replace" ? "replaced" : "added");
      }

      const compositionMap = new Map<UUID, UUID>();
      const compositionWrites: CompositionSample[] = [];
      const replacedCompositionIds = new Set<UUID>();
      const currentCompositions = new Map(existing.compositionSamples.map((record) => [record.id, record]));
      for (const incoming of data.compositionSamples) {
        const current = currentCompositions.get(incoming.id);
        if (policy === "skip-existing" && current) {
          compositionMap.set(incoming.id, current.id);
          mark("compositionSamples", "skipped");
          continue;
        }
        const targetId = policy === "duplicate-as-new" ? createUuid() : incoming.id;
        compositionMap.set(incoming.id, targetId);
        if (policy === "replace" && current) replacedCompositionIds.add(current.id);
        compositionWrites.push({
          ...incoming,
          id: targetId,
          sampleIds: incoming.sampleIds.map((sampleId) => sampleMap.get(sampleId) ?? sampleId),
        });
        mark("compositionSamples", current && policy === "replace" ? "replaced" : "added");
      }

      const payloadWrites: StrokePayload[] = [];
      const currentPayloads = new Map(existing.strokePayloads.map((record) => [record.id, record]));
      const replacedOwners = new Set([...replacedSampleIds, ...replacedCompositionIds]);
      for (const incoming of data.strokePayloads) {
        const targetOwner = sampleMap.get(incoming.sampleId) ?? compositionMap.get(incoming.sampleId);
        if (!targetOwner) continue;
        const sampleSkipped = data.glyphSamples.some((item) => item.id === incoming.sampleId && !sampleWrites.some((write) => write.id === targetOwner));
        const compositionSkipped = data.compositionSamples.some((item) => item.id === incoming.sampleId && !compositionWrites.some((write) => write.id === targetOwner));
        if (sampleSkipped || compositionSkipped) continue;
        let targetPayloadId = policy === "duplicate-as-new" ? createUuid() : incoming.id;
        const collision = currentPayloads.get(targetPayloadId);
        if (collision && collision.sampleId !== targetOwner) targetPayloadId = createUuid();
        payloadWrites.push({ ...incoming, id: targetPayloadId, sampleId: targetOwner });
        const sample = sampleWrites.find((item) => item.id === targetOwner);
        if (sample) sample.strokePayloadId = targetPayloadId;
        const composition = compositionWrites.find((item) => item.id === targetOwner);
        if (composition) composition.strokePayloadId = targetPayloadId;
      }

      for (const project of data.renderProjects) {
        const current = existing.renderProjects.find((item) => item.id === project.id);
        if (policy === "skip-existing" && current) { mark("renderProjects", "skipped"); continue; }
        const targetId = policy === "duplicate-as-new" ? createUuid() : project.id;
        await database.renderProjects.put(remapRenderProject(project, targetId, sampleMap));
        mark("renderProjects", current && policy === "replace" ? "replaced" : "added");
      }
      for (const project of data.fontProjects) {
        const current = existing.fontProjects.find((item) => item.id === project.id);
        if (policy === "skip-existing" && current) { mark("fontProjects", "skipped"); continue; }
        const targetId = policy === "duplicate-as-new" ? createUuid() : project.id;
        await database.fontProjects.put(remapFontProject(project, targetId, glyphMap));
        mark("fontProjects", current && policy === "replace" ? "replaced" : "added");
      }
      for (const session of data.collectionSessions) {
        const current = existing.collectionSessions.find((item) => item.id === session.id);
        if (policy === "skip-existing" && current) { mark("collectionSessions", "skipped"); continue; }
        const targetId = policy === "duplicate-as-new" ? createUuid() : session.id;
        await database.collectionSessions.put({ ...session, id: targetId });
        mark("collectionSessions", current && policy === "replace" ? "replaced" : "added");
      }

      if (replacedOwners.size > 0) {
        await database.strokePayloads.where("sampleId").anyOf([...replacedOwners]).delete();
      }
      if (catalogWrites.length) await database.glyphCatalog.bulkPut(catalogWrites);
      if (payloadWrites.length) await database.strokePayloads.bulkPut(payloadWrites);
      if (sampleWrites.length) await database.glyphSamples.bulkPut(sampleWrites);
      if (compositionWrites.length) await database.compositionSamples.bulkPut(compositionWrites);
    },
  );

  return { ...counters, policy, preferences: data.preferences };
}

export async function clearAllLocalData(database: MyHandwritingDatabase = localDatabase): Promise<void> {
  await database.transaction("rw", database.tables, async () => {
    await Promise.all(database.tables.map((table) => table.clear()));
  });
}

export async function getLocalDataSummary(database: MyHandwritingDatabase = localDatabase) {
  const [
    glyphCatalog, glyphSamples, strokePayloads, compositionSamples,
    collectionSessions, renderProjects, fontProjects,
  ] = await Promise.all([
    database.glyphCatalog.count(),
    database.glyphSamples.count(),
    database.strokePayloads.count(),
    database.compositionSamples.count(),
    database.collectionSessions.count(),
    database.renderProjects.count(),
    database.fontProjects.count(),
  ]);
  return { glyphCatalog, glyphSamples, strokePayloads, compositionSamples, collectionSessions, renderProjects, fontProjects };
}
