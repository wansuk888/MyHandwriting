import Dexie, { type Table } from "dexie";
import type {
  CollectionSession,
  CompositionSample,
  ExportJob,
  FontProject,
  GlyphCatalog,
  GlyphSample,
  ISODateTime,
  RenderProject,
  StrokePayload,
  SyncMetadataRecord,
  SyncOutbox,
  UUID,
} from "../glyphs/glyph-types";

export const DATABASE_NAME = "myhandwriting-local";
export const DATABASE_SCHEMA_VERSION = 2;

export const SCHEMA_V1 = {
  glyphCatalog: "&id,&codePoint,script,category",
  glyphSamples: "&id,glyphId,status,createdAt,revision",
  strokePayloads: "&id,&sampleId,createdAt",
  compositionSamples: "&id,normalizedText,status,script,createdAt,revision",
  collectionSessions: "&id,startedAt,script",
  renderProjects: "&id,updatedAt",
  fontProjects: "&id,updatedAt",
  exportJobs: "&id,createdAt,status",
  syncOutbox: "&id,&operationId,entityType,entityId,status,[status+nextAttemptAt]",
  syncMetadata: "&key",
} as const;

export const SCHEMA_V2 = {
  glyphCatalog: "&id,&codePoint,script,category",
  glyphSamples:
    "&id,glyphId,status,createdAt,updatedAt,revision,[glyphId+status],[status+updatedAt]",
  strokePayloads: "&id,&sampleId,createdAt",
  compositionSamples: "&id,normalizedText,status,script,createdAt,revision",
  collectionSessions: "&id,startedAt,script",
  renderProjects: "&id,updatedAt",
  fontProjects: "&id,updatedAt",
  exportJobs: "&id,createdAt,status",
  syncOutbox: "&id,&operationId,entityType,entityId,status,[status+nextAttemptAt]",
  syncMetadata: "&key",
} as const;

export class MyHandwritingDatabase extends Dexie {
  glyphCatalog!: Table<GlyphCatalog, UUID>;
  glyphSamples!: Table<GlyphSample, UUID>;
  strokePayloads!: Table<StrokePayload, UUID>;
  compositionSamples!: Table<CompositionSample, UUID>;
  collectionSessions!: Table<CollectionSession, UUID>;
  renderProjects!: Table<RenderProject, UUID>;
  fontProjects!: Table<FontProject, UUID>;
  exportJobs!: Table<ExportJob, UUID>;
  syncOutbox!: Table<SyncOutbox, UUID>;
  syncMetadata!: Table<SyncMetadataRecord, string>;

  constructor(name = DATABASE_NAME) {
    super(name);

    this.version(1).stores({ ...SCHEMA_V1 });

    this.version(2)
      .stores({ ...SCHEMA_V2 })
      .upgrade(async (transaction) => {
        await transaction.table("glyphSamples").toCollection().modify((record) => {
          const sample = record as {
            createdAt: ISODateTime;
            updatedAt?: ISODateTime;
            status: string;
            deletedAt?: ISODateTime | null;
          };

          if (!sample.updatedAt) {
            sample.updatedAt = sample.createdAt;
          }

          if (sample.deletedAt === undefined) {
            sample.deletedAt =
              sample.status === "deleted" ? sample.updatedAt : null;
          }
        });
      });
  }
}

export const localDatabase = new MyHandwritingDatabase();
