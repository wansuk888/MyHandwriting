export type UUID = string;
export type ISODateTime = string;
export type GlyphScript = "thai" | "latin" | "common";
export type GlyphCategory = "consonant" | "vowel" | "tone" | "digit" | "punctuation" | "symbol";
export type GlyphMarkClass = "base" | "above" | "below" | "preBase" | "postBase" | "spacing";
export type GlyphSampleType = "glyph" | "grapheme" | "word-context";
export type GlyphSampleStatus = "draft" | "active" | "review" | "inactive" | "deleted";
export type DatasetStatus = GlyphSampleStatus;
export type PointerType = "pen" | "touch" | "mouse";

export interface GlyphCatalog {
  id: UUID;
  codePoint: string;
  character: string;
  script: GlyphScript;
  category: GlyphCategory;
  markClass: GlyphMarkClass | null;
  defaultAdvance: number | null;
  createdAt: ISODateTime;
  revision?: number;
}
export interface StrokePoint {
  x: number;
  y: number;
  t: number;
  p?: number;
  tiltX?: number;
  tiltY?: number;
  twist?: number;
}
export interface RawStroke {
  pointerType: PointerType;
  width: number;
  color: string;
  points: StrokePoint[];
}
export interface StrokePayload {
  id: UUID;
  sampleId: UUID;
  coordinateSpace: "normalized-v1";
  canvasWidth: number;
  canvasHeight: number;
  pressureSupported: boolean;
  pointerTypes: PointerType[];
  strokes: RawStroke[];
  rawChecksum: string;
  createdAt: ISODateTime;
}
export interface AnchorPoint {
  x: number;
  y: number;
}
export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface GlyphSample {
  id: UUID;
  glyphId: UUID;
  sampleType: GlyphSampleType;
  sourceText: string;
  status: GlyphSampleStatus;
  qualityScore: number | null;
  randomWeight: number;
  baseline: number;
  advanceWidth: number;
  anchors: Record<string, AnchorPoint>;
  boundingBox: BoundingBox;
  strokePayloadId: UUID;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  revision: number;
  deletedAt: ISODateTime | null;
}
export interface CompositionSample {
  id: UUID;
  text: string;
  normalizedText: string;
  script: GlyphScript;
  sampleIds: UUID[];
  strokePayloadId: UUID;
  contextType: string;
  status: DatasetStatus;
  qualityScore: number | null;
  createdAt: ISODateTime;
  revision: number;
  deletedAt?: ISODateTime | null;
}
export interface CollectionSession {
  id: UUID;
  startedAt: ISODateTime;
  endedAt: ISODateTime | null;
  script: GlyphScript;
  targetSetId: UUID | null;
  targetCount: number;
  savedCount: number;
  deviceInfo: {
    pointerTypes: PointerType[];
    viewportWidth?: number;
    viewportHeight?: number;
  };
  notes: string | null;
  revision?: number;
}

export type RenderConfig = Record<string, unknown>;
export interface RenderManifest {
  seed: number;
  datasetRevision: number;
  sampleIds: UUID[];
  config?: object;
  generatedAt?: ISODateTime;
  fallbackGlyphIds?: UUID[];
}
export interface RenderProject {
  id: UUID;
  title: string;
  sourceText: string;
  renderConfig: RenderConfig;
  seed: number;
  datasetRevision: number;
  renderManifest: RenderManifest | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  revision?: number;
}
export interface ExportedFile {
  name: string;
  mimeType: string;
  size: number;
  createdAt: ISODateTime;
}
export interface FontProject {
  id: UUID;
  name: string;
  familyName: string;
  styleName: string;
  glyphCoverage: {
    total: number;
    covered: number;
    missingGlyphIds: UUID[];
  };
  buildStatus: "draft" | "queued" | "building" | "ready" | "failed" | "experimental";
  buildVersion: string | null;
  exportedFiles: ExportedFile[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  revision?: number;
}
export type SyncEntityType =
  | "glyphCatalog"
  | "glyphSample"
  | "compositionSample"
  | "collectionSession"
  | "renderProject"
  | "fontProject";
export type SyncOperation = "create" | "update" | "delete";
export type SyncOperationStatus = "pending" | "processing" | "synced" | "failed" | "conflict";
export interface SyncOperationSnapshot {
  metadata: Record<string, unknown> | null;
  strokePayload: Record<string, unknown> | null;
}
export interface SyncOutbox {
  id: UUID;
  operationId: UUID;
  entityType: SyncEntityType;
  entityId: UUID;
  operation: SyncOperation;
  payloadRef: UUID | null;
  baseRevision: number;
  createdAt: ISODateTime;
  retryCount: number;
  nextAttemptAt: ISODateTime;
  status: SyncOperationStatus;
  lastErrorCode: string | null;
  snapshotCaptured?: boolean;
  snapshot?: SyncOperationSnapshot | null;
}
export interface SyncConflictRecord {
  id: UUID;
  operationId: UUID;
  entityType: SyncEntityType;
  entityId: UUID;
  baseRevision: number;
  remoteRevision: number;
  localSnapshot: Record<string, unknown> | null;
  remoteSnapshot: Record<string, unknown> | null;
  localPayloadPath?: string | null;
  createdAt: ISODateTime;
}

export interface ExportJob {
  id: UUID;
  createdAt: ISODateTime;
  status: "queued" | "processing" | "completed" | "failed";
  format: "svg" | "png" | "pdf" | "ttf" | "otf";
}
export interface SyncMetadataRecord {
  key: string;
  value: string | number | boolean | null;
  updatedAt: ISODateTime;
}
