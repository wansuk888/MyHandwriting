import type { GlyphCatalog, UUID } from "../../glyphs/glyph-types";
import { assertUuid } from "../id";
import { localDatabase, type MyHandwritingDatabase } from "../db";
import { enqueueSyncOperation } from "../sync-outbox-repository";

export type GlyphCatalogUpdate = Partial<
  Omit<GlyphCatalog, "id" | "createdAt">
>;

export interface GlyphCatalogRepository {
  create(glyph: GlyphCatalog): Promise<void>;
  getById(id: UUID): Promise<GlyphCatalog | undefined>;
  getByCodePoint(codePoint: string): Promise<GlyphCatalog | undefined>;
  list(): Promise<GlyphCatalog[]>;
  update(id: UUID, changes: GlyphCatalogUpdate): Promise<GlyphCatalog>;
  delete(id: UUID): Promise<void>;
}

export class DexieGlyphCatalogRepository implements GlyphCatalogRepository {
  constructor(private readonly database: MyHandwritingDatabase = localDatabase) {}

  async create(glyph: GlyphCatalog): Promise<void> {
    assertUuid(glyph.id, "Glyph catalog id");
    const saved = { ...glyph };
    await this.database.glyphCatalog.add(saved);
    await enqueueSyncOperation({ entityType: "glyphCatalog", entityId: saved.id, operation: "create", baseRevision: 0, snapshot: { metadata: saved as unknown as Record<string, unknown>, strokePayload: null } }, this.database);
  }

  getById(id: UUID): Promise<GlyphCatalog | undefined> {
    return this.database.glyphCatalog.get(id);
  }

  getByCodePoint(codePoint: string): Promise<GlyphCatalog | undefined> {
    return this.database.glyphCatalog.where("codePoint").equals(codePoint).first();
  }

  list(): Promise<GlyphCatalog[]> {
    return this.database.glyphCatalog.orderBy("codePoint").toArray();
  }

  async update(id: UUID, changes: GlyphCatalogUpdate): Promise<GlyphCatalog> {
    const current = await this.database.glyphCatalog.get(id);
    if (!current) {
      throw new Error("Glyph catalog record was not found.");
    }

    const updated: GlyphCatalog = {
      ...current,
      ...changes,
      id: current.id,
      ...(current.revision !== undefined ? { revision: current.revision + 1 } : {}),
    };
    await this.database.glyphCatalog.put(updated);
    await enqueueSyncOperation({ entityType: "glyphCatalog", entityId: id, operation: "update", baseRevision: current.revision ?? 0, snapshot: { metadata: updated as unknown as Record<string, unknown>, strokePayload: null } }, this.database);
    return updated;
  }

  async delete(id: UUID): Promise<void> {
    const existing = await this.database.glyphCatalog.get(id);
    if (!existing) return;
    await this.database.transaction(
      "rw",
      this.database.glyphCatalog,
      this.database.glyphSamples,
      async () => {
        const sampleCount = await this.database.glyphSamples
          .where("glyphId")
          .equals(id)
          .count();

        if (sampleCount > 0) {
          throw new Error("A glyph catalog record cannot be deleted while samples reference it.");
        }

        await this.database.glyphCatalog.delete(id);
      },
    );
    await enqueueSyncOperation({ entityType: "glyphCatalog", entityId: id, operation: "delete", baseRevision: existing.revision ?? 0, snapshot: null }, this.database);
  }
}
