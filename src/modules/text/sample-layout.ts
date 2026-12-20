import type { GlyphSample, StrokePayload } from "../glyphs/glyph-types";
import type { ShapedGlyph } from "./harfbuzz-thai";

export interface HandwritingSampleAsset {
  character: string;
  sample: GlyphSample;
  payload: StrokePayload;
}

export interface PositionedSampleGlyph {
  glyph: ShapedGlyph;
  originX: number;
  originY: number;
  sample: HandwritingSampleAsset | null;
}

export function positionShapedGlyphs(
  glyphs: ShapedGlyph[],
  samples: ReadonlyMap<string, HandwritingSampleAsset>,
): PositionedSampleGlyph[] {
  let penX = 0;
  let penY = 0;

  return glyphs.map((glyph) => {
    const placed: PositionedSampleGlyph = {
      glyph,
      originX: penX + glyph.xOffset,
      originY: penY + glyph.yOffset,
      sample: glyph.sourceCharacter
        ? samples.get(glyph.sourceCharacter) ?? null
        : null,
    };

    penX += glyph.xAdvance;
    penY += glyph.yAdvance;
    return placed;
  });
}

export function mapNormalizedSamplePointToFontUnits(
  point: { x: number; y: number },
  sample: GlyphSample,
  extents: NonNullable<ShapedGlyph["extents"]>,
): { x: number; y: number } {
  const box = sample.boundingBox;
  const relativeX =
    box.width > 0 ? (point.x - box.x) / box.width : point.x;
  const relativeY =
    box.height > 0 ? (point.y - box.y) / box.height : point.y;

  return {
    x: extents.xBearing + relativeX * extents.width,
    y: extents.yBearing + relativeY * extents.height,
  };
}

export function sampleStrokeWidthInFontUnits(
  strokeWidth: number,
  payload: StrokePayload,
  extents: NonNullable<ShapedGlyph["extents"]>,
): number {
  const canvasWidth = Math.max(1, payload.canvasWidth);
  return Math.max(1, (strokeWidth / canvasWidth) * Math.abs(extents.width));
}
