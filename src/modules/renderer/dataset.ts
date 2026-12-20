import type {
  GlyphCatalog,
  GlyphSample,
  StrokePayload,
} from "../glyphs/glyph-types";
import { localDatabase } from "../storage/db";
import type { RendererDataset, RendererSampleAsset } from "./types";
import { stableHash32 } from "./prng";

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }

  if (Array.isArray(value)) {
    return "[" + value.map(stableSerialize).join(",") + "]";
  }

  const record = value as Record<string, unknown>;
  return (
    "{" +
    Object.keys(record)
      .sort()
      .map((key) => JSON.stringify(key) + ":" + stableSerialize(record[key]))
      .join(",") +
    "}"
  );
}

export function computeRendererDatasetRevision(
  catalog: GlyphCatalog[],
  samples: GlyphSample[],
  payloads: StrokePayload[],
): number {
  const canonical = {
    catalog: [...catalog].sort((left, right) => left.id.localeCompare(right.id)),
    samples: [...samples].sort((left, right) => left.id.localeCompare(right.id)),
    payloads: [...payloads].sort((left, right) => left.id.localeCompare(right.id)),
  };

  return stableHash32(stableSerialize(canonical));
}

export async function loadRendererDataset(): Promise<RendererDataset> {
  const [catalog, samples, payloads] = await localDatabase.transaction(
    "r",
    localDatabase.glyphCatalog,
    localDatabase.glyphSamples,
    localDatabase.strokePayloads,
    async () =>
      Promise.all([
        localDatabase.glyphCatalog.toArray(),
        localDatabase.glyphSamples.toArray(),
        localDatabase.strokePayloads.toArray(),
      ]),
  );

  const glyphById = new Map(catalog.map((glyph) => [glyph.id, glyph]));
  const payloadById = new Map(payloads.map((payload) => [payload.id, payload]));

  const assets: RendererSampleAsset[] = samples.flatMap((sample) => {
    const glyph = glyphById.get(sample.glyphId);
    if (!glyph) return [];

    return [{
      character: glyph.character,
      sample,
      payload: payloadById.get(sample.strokePayloadId),
    }];
  });

  return {
    revision: computeRendererDatasetRevision(catalog, samples, payloads),
    samples: assets,
  };
}
