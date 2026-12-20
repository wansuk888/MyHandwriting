import type {
  GlyphSample,
  StrokePayload,
  StrokePoint,
  UUID,
} from "../glyphs/glyph-types";
import type { ShapedGlyph } from "../text/harfbuzz-thai";
import type { RenderManifest } from "../glyphs/glyph-types";

export type RendererMode =
  | "natural"
  | "realistic"
  | "clean"
  | "random"
  | "consistent";

export type RenderFallbackReason =
  | "unmapped-source"
  | "no-sample"
  | "no-eligible-sample"
  | "missing-reference-extents";

export interface RendererConfig {
  mode: RendererMode;
  seed: number;
  variationAmount?: number;
}

export interface RendererVariationBounds {
  scaleFraction: number;
  rotationDegrees: number;
  baselineJitterEm: number;
  spacingJitterEm: number;
  markScaleFraction: number;
  markRotationDegrees: number;
}

export interface EffectiveRendererConfig extends RendererConfig {
  variationAmount: number;
  variationBounds: RendererVariationBounds;
}

export interface RendererSampleAsset {
  character: string;
  sample: GlyphSample;
  payload: StrokePayload | undefined;
}

export interface RendererDataset {
  revision: number;
  samples: RendererSampleAsset[];
}

export interface RenderedStrokePoint extends StrokePoint {
  x: number;
  y: number;
}

export interface RenderedStroke {
  pointerType: StrokePayload["pointerTypes"][number] | "pen" | "touch" | "mouse";
  color: string;
  width: number;
  points: RenderedStrokePoint[];
}

export interface RenderedGlyph {
  glyph: ShapedGlyph;
  originX: number;
  originY: number;
  sample: RendererSampleAsset | null;
  strokes: RenderedStroke[];
  variation: {
    scale: number;
    rotationDegrees: number;
  };
  fallbackReason: RenderFallbackReason | null;
}

export interface RenderCoverageEntry {
  index: number;
  glyphId: number;
  cluster: number;
  sourceText: string;
  sourceCharacter: string | null;
  sampleId: UUID | null;
  status: "handwriting" | "fallback";
  fallbackReason: RenderFallbackReason | null;
}

export interface RenderCoverage {
  glyphCount: number;
  handwritingGlyphCount: number;
  fallbackGlyphCount: number;
  unmappedGlyphCount: number;
  missingSampleGlyphCount: number;
  entries: RenderCoverageEntry[];
}

export interface RendererOutput {
  glyphs: RenderedGlyph[];
  coverage: RenderCoverage;
  manifest: RenderManifest;
}
