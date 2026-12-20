import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RenderProject } from "../../src/modules/glyphs/glyph-types";
import { MyHandwritingDatabase } from "../../src/modules/storage/db";
import { createUuid } from "../../src/modules/storage/id";
import { DexieRenderProjectRepository } from "../../src/modules/storage/repositories/render-project-repository";

let database: MyHandwritingDatabase;
let repository: DexieRenderProjectRepository;

function makeProject(id = createUuid(), updatedAt = "2026-12-20T00:00:00.000Z"): RenderProject {
  return {
    id,
    title: "Thai document",
    sourceText: "สวัสดี กุ้",
    renderConfig: { mode: "clean", seedMode: "fixed" },
    seed: 12345,
    datasetRevision: 77,
    renderManifest: {
      seed: 12345,
      datasetRevision: 77,
      sampleIds: [],
      config: { mode: "clean" },
    },
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt,
  };
}

beforeEach(async () => {
  database = new MyHandwritingDatabase("myhandwriting-render-project-" + createUuid());
  await database.open();
  repository = new DexieRenderProjectRepository(database);
});

afterEach(async () => {
  await database.delete();
});

describe("RenderProject repository", () => {
  it("saves, restores and orders local render projects by update time", async () => {
    const first = makeProject();
    const second = makeProject(createUuid(), "2026-12-20T01:00:00.000Z");
    await repository.save(first);
    await repository.save(second);

    expect(await repository.getById(first.id)).toEqual(first);
    expect(await repository.getLatest()).toEqual(second);
    expect((await repository.list()).map((project) => project.id)).toEqual([
      second.id,
      first.id,
    ]);
  });

  it("updates an existing project without changing its identifier", async () => {
    const project = makeProject();
    await repository.save(project);
    await repository.save({
      ...project,
      title: "Updated title",
      updatedAt: "2026-12-20T02:00:00.000Z",
    });
    expect(await repository.getById(project.id)).toMatchObject({
      id: project.id,
      title: "Updated title",
    });
  });

  it("rejects empty titles and invalid seeds", async () => {
    await expect(repository.save({ ...makeProject(), title: " " })).rejects.toThrow(
      "title must not be empty",
    );
    await expect(repository.save({ ...makeProject(), seed: -1 })).rejects.toThrow(
      "unsigned 32-bit integer",
    );
  });
});
