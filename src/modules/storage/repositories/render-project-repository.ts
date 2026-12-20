import type { RenderProject, UUID } from "../../glyphs/glyph-types";
import { assertUuid } from "../id";
import { localDatabase, type MyHandwritingDatabase } from "../db";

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
    await this.database.renderProjects.put(project);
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
    await this.database.renderProjects.delete(id);
  }
}
