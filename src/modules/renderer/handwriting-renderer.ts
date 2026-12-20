import type { RenderManifest } from "../glyphs/glyph-types";
import type { ShapedGlyph, ThaiShapingResult } from "../text/harfbuzz-thai";
import { createSeededRandom, randomBetween, stableHash32 } from "./prng";
import type {
  EffectiveRendererConfig,
  RenderCoverage,
  RenderFallbackReason,
  RenderedGlyph,
  RenderedStroke,
  RendererConfig,
  RendererDataset,
  RendererMode,
  RendererSampleAsset,
  RendererVariationBounds,
} from "./types";

const MODE_BOUNDS: Record<RendererMode, RendererVariationBounds> = {
  natural: { scaleFraction: 0.014, rotationDegrees: 0.8, baselineJitterEm: 0.0035, spacingJitterEm: 0.005, markScaleFraction: 0.006, markRotationDegrees: 0.25 },
  realistic: { scaleFraction: 0.025, rotationDegrees: 1.4, baselineJitterEm: 0.006, spacingJitterEm: 0.009, markScaleFraction: 0.009, markRotationDegrees: 0.35 },
  clean: { scaleFraction: 0, rotationDegrees: 0, baselineJitterEm: 0, spacingJitterEm: 0, markScaleFraction: 0, markRotationDegrees: 0 },
  random: { scaleFraction: 0.04, rotationDegrees: 2, baselineJitterEm: 0.01, spacingJitterEm: 0.016, markScaleFraction: 0.01, markRotationDegrees: 0.35 },
  consistent: { scaleFraction: 0.009, rotationDegrees: 0.35, baselineJitterEm: 0.002, spacingJitterEm: 0.0025, markScaleFraction: 0.005, markRotationDegrees: 0.2 },
};

function validateInput(dataset: RendererDataset, config: RendererConfig, result: ThaiShapingResult): void {
  if (!Number.isSafeInteger(config.seed) || config.seed < 0 || config.seed > 0xffffffff) {
    throw new RangeError("Renderer seed must be an unsigned 32-bit integer.");
  }
  const variationAmount = config.variationAmount ?? 100;
  if (!Number.isFinite(variationAmount) || variationAmount < 0 || variationAmount > 100) {
    throw new RangeError("Variation amount must be between 0 and 100.");
  }
  if (!Number.isSafeInteger(dataset.revision) || dataset.revision < 0) {
    throw new RangeError("Dataset revision must be a non-negative safe integer.");
  }
  if (!Number.isFinite(result.upem) || result.upem <= 0) {
    throw new RangeError("The shaping result must contain a positive UPEM value.");
  }
  if (!Object.prototype.hasOwnProperty.call(MODE_BOUNDS, config.mode)) {
    throw new Error("Unsupported handwriting renderer mode.");
  }
}

function isNormalizedPoint(point: { x: number; y: number }): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
}

function isEligibleAsset(asset: RendererSampleAsset): boolean {
  const { sample, payload } = asset;
  const box = sample.boundingBox;
  if (
    sample.status !== "active" || sample.deletedAt != null ||
    !Number.isFinite(sample.randomWeight) || sample.randomWeight <= 0 ||
    !Number.isFinite(sample.baseline) || sample.baseline < 0 || sample.baseline > 1 ||
    !Number.isFinite(sample.advanceWidth) || sample.advanceWidth <= 0 ||
    !Number.isFinite(box.x) || !Number.isFinite(box.y) ||
    !Number.isFinite(box.width) || !Number.isFinite(box.height) ||
    box.width <= 0 || box.height <= 0 ||
    !payload || payload.sampleId !== sample.id || payload.id !== sample.strokePayloadId ||
    payload.coordinateSpace !== "normalized-v1" ||
    !Number.isFinite(payload.canvasWidth) || payload.canvasWidth <= 0 ||
    !Number.isFinite(payload.canvasHeight) || payload.canvasHeight <= 0 ||
    payload.strokes.length === 0
  ) return false;

  return payload.strokes.every((stroke) =>
    Number.isFinite(stroke.width) && stroke.width > 0 &&
    stroke.points.length > 0 &&
    stroke.points.every((point) => isNormalizedPoint(point) && Number.isFinite(point.t))
  );
}

function groupAssetsByCharacter(assets: RendererSampleAsset[]): {
  all: Map<string, RendererSampleAsset[]>;
  eligible: Map<string, RendererSampleAsset[]>;
} {
  const all = new Map<string, RendererSampleAsset[]>();
  const eligible = new Map<string, RendererSampleAsset[]>();
  const seenIds = new Set<string>();

  for (const asset of [...assets].sort((left, right) => left.sample.id.localeCompare(right.sample.id))) {
    if (seenIds.has(asset.sample.id)) continue;
    seenIds.add(asset.sample.id);
    const allGroup = all.get(asset.character) ?? [];
    allGroup.push(asset);
    all.set(asset.character, allGroup);

    if (isEligibleAsset(asset)) {
      const eligibleGroup = eligible.get(asset.character) ?? [];
      eligibleGroup.push(asset);
      eligible.set(asset.character, eligibleGroup);
    }
  }
  return { all, eligible };
}

function chooseCleanSample(candidates: RendererSampleAsset[]): RendererSampleAsset {
  return [...candidates].sort((left, right) => {
    const leftQuality = left.sample.qualityScore ?? Number.NEGATIVE_INFINITY;
    const rightQuality = right.sample.qualityScore ?? Number.NEGATIVE_INFINITY;
    return rightQuality - leftQuality ||
      right.sample.randomWeight - left.sample.randomWeight ||
      left.sample.id.localeCompare(right.sample.id);
  })[0];
}

function chooseWeightedSample(candidates: RendererSampleAsset[], random: () => number): RendererSampleAsset {
  if (candidates.length === 1) return candidates[0];
  const maximumWeight = Math.max(...candidates.map((asset) => asset.sample.randomWeight));
  const normalizedWeights = candidates.map((asset) => asset.sample.randomWeight / maximumWeight);
  const totalWeight = normalizedWeights.reduce((sum, weight) => sum + weight, 0);
  let target = random() * totalWeight;

  for (let index = 0; index < candidates.length; index += 1) {
    target -= normalizedWeights[index];
    if (target < 0) return candidates[index];
  }
  return candidates[candidates.length - 1];
}

function chooseSample(
  candidates: RendererSampleAsset[],
  previousSampleId: string | null,
  mode: RendererMode,
  seed: number,
  character: string,
  occurrence: number,
  random: () => number,
): RendererSampleAsset {
  const alternatives = previousSampleId && candidates.length > 1
    ? candidates.filter((candidate) => candidate.sample.id !== previousSampleId)
    : candidates;
  const pool = alternatives.length > 0 ? alternatives : candidates;

  if (mode === "clean") return chooseCleanSample(pool);
  if (mode === "consistent") {
    const preferredRandom = createSeededRandom(stableHash32(seed + ":consistent:" + character));
    const preferred = chooseWeightedSample(candidates, preferredRandom);
    if (preferred.sample.id !== previousSampleId || candidates.length === 1) return preferred;
    const alternateRandom = createSeededRandom(
      stableHash32(seed + ":consistent-adjacent:" + character + ":" + occurrence),
    );
    return chooseWeightedSample(pool, alternateRandom);
  }
  return chooseWeightedSample(pool, random);
}

function validAnchor(value: { x: number; y: number } | undefined): value is { x: number; y: number } {
  return Boolean(
    value && Number.isFinite(value.x) && Number.isFinite(value.y) &&
    value.x >= 0 && value.x <= 1 && value.y >= 0 && value.y <= 1
  );
}

function getSampleAnchor(glyph: ShapedGlyph, asset: RendererSampleAsset): { x: number; y: number } {
  const { sample } = asset;
  const box = sample.boundingBox;
  const centerX = box.x + box.width / 2;
  const anchors = sample.anchors ?? {};
  const baseline = validAnchor(anchors.baseline)
    ? anchors.baseline
    : { x: centerX, y: sample.baseline };
  const attachment = validAnchor(anchors.attachment)
    ? anchors.attachment
    : validAnchor(anchors.attach) ? anchors.attach : undefined;

  if (glyph.sourceRole === "above") {
    if (validAnchor(anchors.bottom)) return anchors.bottom;
    return attachment ?? baseline;
  }
  if (glyph.sourceRole === "below") {
    if (validAnchor(anchors.top)) return anchors.top;
    return attachment ?? { x: centerX, y: box.y };
  }
  return baseline;
}

function isMarkGlyph(glyph: ShapedGlyph): boolean {
  return glyph.glyphClass === 3 || glyph.sourceRole === "above" || glyph.sourceRole === "below";
}

function mapSampleStrokes(
  glyph: ShapedGlyph,
  asset: RendererSampleAsset,
  scale: number,
  rotationDegrees: number,
): RenderedStroke[] {
  const payload = asset.payload;
  const extents = glyph.extents;
  if (!payload || !extents) return [];

  const { sample } = asset;
  const box = sample.boundingBox;
  const anchor = getSampleAnchor(glyph, asset);
  const useAdvanceMetric = !isMarkGlyph(glyph) && glyph.xAdvance > 0 &&
    Number.isFinite(sample.advanceWidth) && sample.advanceWidth > 0;
  const scaleX = useAdvanceMetric ? glyph.xAdvance / sample.advanceWidth : Math.abs(extents.width) / box.width;
  const scaleY = Math.abs(extents.height) / box.height;
  if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY) || scaleX <= 0 || scaleY <= 0) return [];

  const leftBearing = useAdvanceMetric ? (sample.advanceWidth - box.width) / 2 : 0;
  const pivotX = useAdvanceMetric
    ? (anchor.x - box.x + leftBearing) * scaleX
    : extents.xBearing + ((anchor.x - box.x) / box.width) * extents.width;
  const radians = (rotationDegrees * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const strokeScale = Math.sqrt(Math.abs(scaleX * scaleY)) * scale;

  return payload.strokes.map((stroke) => ({
    pointerType: stroke.pointerType,
    color: stroke.color,
    width: Math.max(0.25, (stroke.width / payload.canvasWidth) * strokeScale),
    points: stroke.points.map((point) => {
      const originalX = useAdvanceMetric
        ? (point.x - box.x + leftBearing) * scaleX
        : extents.xBearing + ((point.x - box.x) / box.width) * extents.width;
      const originalY = (anchor.y - point.y) * scaleY;
      const deltaX = originalX - pivotX;
      const deltaY = originalY;
      return {
        ...point,
        x: pivotX + (deltaX * cosine - deltaY * sine) * scale,
        y: (deltaX * sine + deltaY * cosine) * scale,
      };
    }),
  }));
}

function getFallbackReason(
  glyph: ShapedGlyph,
  allAssets: Map<string, RendererSampleAsset[]>,
  eligibleAssets: Map<string, RendererSampleAsset[]>,
): RenderFallbackReason | null {
  if (!glyph.sourceCharacter) return "unmapped-source";
  if ((allAssets.get(glyph.sourceCharacter) ?? []).length === 0) return "no-sample";
  if ((eligibleAssets.get(glyph.sourceCharacter) ?? []).length === 0) return "no-eligible-sample";
  if (!glyph.extents || glyph.extents.width === 0 || glyph.extents.height === 0) {
    return "missing-reference-extents";
  }
  return null;
}

export function renderShapedText(
  result: ThaiShapingResult,
  dataset: RendererDataset,
  config: RendererConfig,
): { glyphs: RenderedGlyph[]; coverage: RenderCoverage; manifest: RenderManifest } {
  validateInput(dataset, config, result);

  const amount = (config.variationAmount ?? 100) / 100;
  const baseBounds = MODE_BOUNDS[config.mode];
  const bounds: RendererVariationBounds = {
    scaleFraction: baseBounds.scaleFraction * amount,
    rotationDegrees: baseBounds.rotationDegrees * amount,
    baselineJitterEm: baseBounds.baselineJitterEm * amount,
    spacingJitterEm: baseBounds.spacingJitterEm * amount,
    markScaleFraction: baseBounds.markScaleFraction * amount,
    markRotationDegrees: baseBounds.markRotationDegrees * amount,
  };
  const effectiveConfig: EffectiveRendererConfig = {
    mode: config.mode,
    seed: config.seed,
    variationAmount: config.variationAmount ?? 100,
    variationBounds: { ...bounds },
  };
  const random = createSeededRandom(config.seed);
  const grouped = groupAssetsByCharacter(dataset.samples);
  const clusterHasSample = new Map<number, boolean>();

  for (const glyph of result.glyphs) {
    const hasCandidate = Boolean(
      glyph.sourceCharacter &&
      glyph.extents &&
      glyph.extents.width !== 0 &&
      glyph.extents.height !== 0 &&
      (grouped.eligible.get(glyph.sourceCharacter)?.length ?? 0) > 0,
    );
    if (hasCandidate) clusterHasSample.set(glyph.cluster, true);
    else if (!clusterHasSample.has(glyph.cluster)) clusterHasSample.set(glyph.cluster, false);
  }

  const clusterOffsets = new Map<number, { spacingX: number; baselineY: number }>();
  const selectedSampleIds = new Set<string>();
  const glyphs: RenderedGlyph[] = [];
  const coverageEntries: RenderCoverage["entries"] = [];
  let previousSampleId: string | null = null;
  let previousClusterHadSample = false;
  let cumulativeSpacing = 0;
  let occurrence = 0;
  let penX = 0;
  let penY = 0;

  for (let index = 0; index < result.glyphs.length; index += 1) {
    const glyph = result.glyphs[index];
    let clusterOffset = clusterOffsets.get(glyph.cluster);

    if (!clusterOffset) {
      const thisClusterHasSample = clusterHasSample.get(glyph.cluster) === true;
      if (thisClusterHasSample && previousClusterHadSample) {
        cumulativeSpacing += randomBetween(
          random,
          -bounds.spacingJitterEm * result.upem,
          bounds.spacingJitterEm * result.upem,
        );
      }
      clusterOffset = {
        spacingX: cumulativeSpacing,
        baselineY: thisClusterHasSample
          ? randomBetween(
              random,
              -bounds.baselineJitterEm * result.upem,
              bounds.baselineJitterEm * result.upem,
            )
          : 0,
      };
      clusterOffsets.set(glyph.cluster, clusterOffset);
      previousClusterHadSample = thisClusterHasSample;
    }

    const fallbackReason = getFallbackReason(glyph, grouped.all, grouped.eligible);
    let selected: RendererSampleAsset | null = null;
    let scale = 1;
    let rotationDegrees = 0;
    let strokes: RenderedStroke[] = [];

    if (!fallbackReason && glyph.sourceCharacter) {
      const candidates = grouped.eligible.get(glyph.sourceCharacter) ?? [];
      selected = chooseSample(
        candidates,
        previousSampleId,
        config.mode,
        config.seed,
        glyph.sourceCharacter,
        occurrence,
        random,
      );

      const mark = isMarkGlyph(glyph);
      const scaleVariation = mark ? bounds.markScaleFraction : bounds.scaleFraction;
      const rotationVariation = mark ? bounds.markRotationDegrees : bounds.rotationDegrees;
      const transformRandom = config.mode === "consistent"
        ? createSeededRandom(stableHash32(
            config.seed + ":transform:" + glyph.sourceCharacter + ":" + selected.sample.id,
          ))
        : random;

      scale = 1 + randomBetween(transformRandom, -scaleVariation, scaleVariation);
      rotationDegrees = randomBetween(transformRandom, -rotationVariation, rotationVariation);
      strokes = mapSampleStrokes(glyph, selected, scale, rotationDegrees);
      if (strokes.length === 0) selected = null;
    }

    const resolvedFallbackReason = selected === null
      ? fallbackReason ?? "missing-reference-extents"
      : null;

    if (selected) {
      selectedSampleIds.add(selected.sample.id);
      previousSampleId = selected.sample.id;
      occurrence += 1;
    } else {
      previousSampleId = null;
      scale = 1;
      rotationDegrees = 0;
      strokes = [];
    }

    glyphs.push({
      glyph,
      originX: penX + clusterOffset.spacingX + glyph.xOffset,
      originY: penY + clusterOffset.baselineY + glyph.yOffset,
      sample: selected,
      strokes,
      variation: { scale, rotationDegrees },
      fallbackReason: resolvedFallbackReason,
    });
    coverageEntries.push({
      index,
      glyphId: glyph.glyphId,
      cluster: glyph.cluster,
      sourceText: glyph.sourceText,
      sourceCharacter: glyph.sourceCharacter,
      sampleId: selected?.sample.id ?? null,
      status: selected ? "handwriting" : "fallback",
      fallbackReason: resolvedFallbackReason,
    });
    penX += glyph.xAdvance;
    penY += glyph.yAdvance;
  }

  const handwritingGlyphCount = glyphs.filter((entry) => entry.sample !== null).length;
  const fallbackGlyphCount = glyphs.length - handwritingGlyphCount;
  const coverage: RenderCoverage = {
    glyphCount: glyphs.length,
    handwritingGlyphCount,
    fallbackGlyphCount,
    unmappedGlyphCount: coverageEntries.filter((entry) => entry.fallbackReason === "unmapped-source").length,
    missingSampleGlyphCount: coverageEntries.filter((entry) =>
      entry.fallbackReason === "no-sample" || entry.fallbackReason === "no-eligible-sample"
    ).length,
    entries: coverageEntries,
  };
  const manifest: RenderManifest = {
    seed: config.seed,
    datasetRevision: dataset.revision,
    sampleIds: Array.from(selectedSampleIds),
    config: effectiveConfig,
  };

  return { glyphs, coverage, manifest };
}
