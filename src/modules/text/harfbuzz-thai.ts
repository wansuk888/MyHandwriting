import type * as HarfBuzz from "harfbuzzjs";
import {
  createUnicodeTextRecord,
  getSourceCodePoints,
  getThaiMarkRole,
  segmentGraphemes,
  type GraphemeSegmentationMethod,
  type SourceCodePoint,
} from "./unicode";

export interface ShapedGlyph {
  glyphId: number;
  glyphName: string;
  cluster: number;
  sourceStart: number;
  sourceEnd: number;
  sourceText: string;
  sourceCharacter: string | null;
  sourceRole: "base" | "above" | "below" | "other";
  glyphClass: number;
  xAdvance: number;
  yAdvance: number;
  xOffset: number;
  yOffset: number;
  path: string;
  extents: {
    xBearing: number;
    yBearing: number;
    width: number;
    height: number;
  } | null;
}

export interface ThaiShapingResult {
  originalText: string;
  normalizedText: string;
  segmentationMethod: GraphemeSegmentationMethod;
  graphemes: string[];
  upem: number;
  glyphs: ShapedGlyph[];
  clusterMapValid: boolean;
  sourceCoverageComplete: boolean;
  totalAdvanceX: number;
  totalAdvanceY: number;
}

export interface ThaiShaper {
  readonly upem: number;
  shape(text: string): ThaiShapingResult;
}

function findClusterRange(
  text: string,
  cluster: number,
  sortedClusters: number[],
): { start: number; end: number; sourceText: string } | null {
  const start = cluster;
  const index = sortedClusters.indexOf(cluster);
  const end = index >= 0 ? sortedClusters[index + 1] ?? text.length : -1;

  if (
    index < 0 ||
    !Number.isInteger(start) ||
    start < 0 ||
    end < start ||
    end > text.length ||
    (start !== text.length && start > 0 && /[\uDC00-\uDFFF]/u.test(text[start] ?? ""))
  ) {
    return null;
  }

  return { start, end, sourceText: text.slice(start, end) };
}

function getSourceCharacterForGlyph(
  glyphId: number,
  glyphClass: number,
  sourcePoints: SourceCodePoint[],
  font: InstanceType<typeof HarfBuzz.Font>,
): SourceCodePoint | null {
  const nominalMatch = sourcePoints.find(
    (point) => font.nominalGlyph(point.codePoint) === glyphId,
  );
  if (nominalMatch) return nominalMatch;

  if (sourcePoints.length === 1) return sourcePoints[0];

  if (glyphClass === 3) {
    const markCandidates = sourcePoints.filter((point) => {
      const role = getThaiMarkRole(point.character);
      const nominalGlyph = font.nominalGlyph(point.codePoint);
      return (
        (role === "above" || role === "below") &&
        nominalGlyph !== undefined &&
        font.face.getGlyphClass(nominalGlyph) === 3
      );
    });

    return markCandidates.length === 1 ? markCandidates[0] : null;
  }

  if (glyphClass === 1 || glyphClass === 2) {
    const baseCandidates = sourcePoints.filter(
      (point) => getThaiMarkRole(point.character) === "base",
    );
    return baseCandidates.length === 1 ? baseCandidates[0] : null;
  }

  return null;
}

export async function createThaiShaper(
  fontData: ArrayBuffer | Uint8Array,
): Promise<ThaiShaper> {
  const hb = await import("harfbuzzjs");
  const blob = new hb.Blob(fontData);
  const face = new hb.Face(blob, 0);
  const font = new hb.Font(face);
  font.setScale(face.upem, face.upem);

  return {
    upem: face.upem,
    shape(text: string): ThaiShapingResult {
      const textRecord = createUnicodeTextRecord(text);
      const segmentation = segmentGraphemes(text);
      const sourcePoints = getSourceCodePoints(text);
      const buffer = new hb.Buffer();

      for (const point of sourcePoints) {
        buffer.add(point.codePoint, point.utf16Start);
      }

      buffer.setDirection(hb.Direction.LTR);
      buffer.setScript("Thai");
      buffer.setLanguage("th");
      buffer.setClusterLevel(hb.ClusterLevel.MONOTONE_GRAPHEMES);
      hb.shape(font, buffer);

      const shaped = buffer.getGlyphInfosAndPositions();
      const clusters = Array.from(new Set(shaped.map((glyph) => glyph.cluster))).sort(
        (left, right) => left - right,
      );
      const validSourceOffsets = new Set(sourcePoints.map((point) => point.utf16Start));
      let clusterMapValid = true;
      const mappedSourceRanges: Array<{ start: number; end: number }> = [];

      const glyphs: ShapedGlyph[] = shaped.map((glyph) => {
        const range = findClusterRange(text, glyph.cluster, clusters);
        if (
          !range ||
          !validSourceOffsets.has(glyph.cluster) ||
          range.sourceText.length === 0
        ) {
          clusterMapValid = false;
        }

        const sourceStart = range?.start ?? glyph.cluster;
        const sourceEnd = range?.end ?? glyph.cluster;
        const clusterSourcePoints = sourcePoints.filter(
          (point) =>
            point.utf16Start >= sourceStart && point.utf16Start < sourceEnd,
        );
        if (range && range.sourceText.length > 0) {
          mappedSourceRanges.push({ start: sourceStart, end: sourceEnd });
        }

        const glyphClass = face.getGlyphClass(glyph.codepoint);
        const mappedSource = getSourceCharacterForGlyph(
          glyph.codepoint,
          glyphClass,
          clusterSourcePoints,
          font,
        );
        const sourceRole = mappedSource
          ? getThaiMarkRole(mappedSource.character)
          : "other";

        return {
          glyphId: glyph.codepoint,
          glyphName: font.glyphName(glyph.codepoint),
          cluster: glyph.cluster,
          sourceStart,
          sourceEnd,
          sourceText: range?.sourceText ?? "",
          sourceCharacter: mappedSource?.character ?? null,
          sourceRole,
          glyphClass,
          xAdvance: glyph.xAdvance ?? 0,
          yAdvance: glyph.yAdvance ?? 0,
          xOffset: glyph.xOffset ?? 0,
          yOffset: glyph.yOffset ?? 0,
          path: font.glyphToPath(glyph.codepoint),
          extents: font.glyphExtents(glyph.codepoint) ?? null,
        };
      });

      const sourceCoverageComplete = sourcePoints.every((point) =>
        mappedSourceRanges.some(
          (range) =>
            point.utf16Start >= range.start && point.utf16Start < range.end,
        ),
      );

      buffer.reset();

      return {
        originalText: textRecord.originalText,
        normalizedText: textRecord.normalizedText,
        segmentationMethod: segmentation.method,
        graphemes: segmentation.segments,
        upem: face.upem,
        glyphs,
        clusterMapValid,
        sourceCoverageComplete,
        totalAdvanceX: glyphs.reduce((sum, glyph) => sum + glyph.xAdvance, 0),
        totalAdvanceY: glyphs.reduce((sum, glyph) => sum + glyph.yAdvance, 0),
      };
    },
  };
}
