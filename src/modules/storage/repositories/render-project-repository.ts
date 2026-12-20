import type { RenderProject, UUID } from "../../glyphs/glyph-types";
import { assertUuid } from "../id";
import { localDatabase, type MyHandwritingDatabase } from "../db";
import { enqueueSyncOperation } from "../sync-outbox-repository";

export interface RenderProjectRepository {
  save(project: RenderProject): Promise<void>;
  getById(id: UUID): Promise<RenderProject | undefined>;
  list(): Promise<RenderProject[]>;
  getLatest(): Promise<RenderProject | undefined>;
  delete(id: UUID): Promise<void>;
}

export class DexieRenderProjectRepository implements RenderProjectRepository {
  constructor(private readonly database: MyHandwritingDatabase = localDatabase) {}

  async save(project: RenderProject): Promise<void> {
    assertUuid(project.id, "Render project id");
    if (!project.title.trim()) {
      throw new Error("Render project title must not be empty.");
    }
    if (!Number.isFinite(project.seed) || !Number.isSafeInteger(project.seed) || project.seed < 0 || project.seed > 0xffffffff) {
      throw new Error("Render project seed must be an unsigned 32-bit integer.");
    }
    if (!Number.isSafeInteger(project.datasetRevision) || project.datasetRevision < 0) {
      throw new Error("Render project dataset revision must be a non-negative integer.");
    }
    const current = await this.database.renderProjects.get(project.id);
    const nextRevision = current?.revision ?? project.revision;
    const saved: RenderProject = {
      ...project,
      ...(nextRevision !== undefined
        ? { revision: current ? nextRevision + 1 : nextRevision }
        : {}),
    };
    await this.database.renderProjects.put(saved);
    await enqueueSyncOperation({ entityType: "renderProject", entityId: project.id, operation: current ? "update" : "create", baseRevision: current?.revision ?? 0, snapshot: { metadata: saved as unknown as Record<string, unknown>, strokePayload: null } }, this.database);
  }

  getById(id: UUID): Promise<RenderProject | undefined> {
    return this.database.renderProjects.get(id);
  }

  list(): Promise<RenderProject[]> {
    return this.database.renderProjects.orderBy("updatedAt").reverse().toArray();
  }

  async getLatest(): Promise<RenderProject | undefined> {
    return this.database.renderProjects.orderBy("updatedAt").reverse().first();
  }

  async delete(id: UUID): Promise<void> {
    const current = await this.database.renderProjects.get(id);
    if (!current) return;
    await this.database.renderProjects.delete(id);
    await enqueueSyncOperation({ entityType: "renderProject", entityId: id, operation: "delete", baseRevision: current.revision ?? 0, snapshot: null }, this.database);
  }
}
