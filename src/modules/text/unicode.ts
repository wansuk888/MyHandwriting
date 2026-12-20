import { splitGraphemes } from "unicode-segmenter/grapheme";

export type GraphemeSegmentationMethod = "intl-segmenter" | "unicode-segmenter";

export interface GraphemeSegmentationResult {
  segments: string[];
  method: GraphemeSegmentationMethod;
}

type IntlSegmenterLike = new (
  locales?: string | string[],
  options?: { granularity: "grapheme" },
) => {
  segment: (input: string) => Iterable<{ segment: string; index: number }>;
};

export interface UnicodeTextRecord {
  originalText: string;
  normalizedText: string;
}

export interface SourceCodePoint {
  character: string;
  codePoint: number;
  utf16Start: number;
  utf16End: number;
}

export function segmentGraphemes(
  value: string,
  forceFallback = false,
): GraphemeSegmentationResult {
  if (!forceFallback) {
    const Segmenter = (
      Intl as unknown as { Segmenter?: IntlSegmenterLike }
    ).Segmenter;

    if (Segmenter) {
      const segmenter = new Segmenter("th", { granularity: "grapheme" });
      return {
        segments: Array.from(segmenter.segment(value), (item) => item.segment),
        method: "intl-segmenter",
      };
    }
  }

  return {
    segments: Array.from(splitGraphemes(value)),
    method: "unicode-segmenter",
  };
}

export function createUnicodeTextRecord(originalText: string): UnicodeTextRecord {
  return {
    originalText,
    normalizedText: originalText.normalize("NFC"),
  };
}

export function getSourceCodePoints(value: string): SourceCodePoint[] {
  const records: SourceCodePoint[] = [];
  let utf16Offset = 0;

  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined) continue;

    records.push({
      character,
      codePoint,
      utf16Start: utf16Offset,
      utf16End: utf16Offset + character.length,
    });
    utf16Offset += character.length;
  }

  return records;
}

export function getThaiMarkRole(
  character: string,
): "base" | "above" | "below" | "other" {
  const codePoint = character.codePointAt(0);
  if (codePoint === undefined) return "other";

  if (codePoint >= 0x0e38 && codePoint <= 0x0e3a) return "below";
  if (
    codePoint === 0x0e31 ||
    (codePoint >= 0x0e34 && codePoint <= 0x0e37) ||
    (codePoint >= 0x0e47 && codePoint <= 0x0e4e)
  ) {
    return "above";
  }

  return codePoint >= 0x0e00 && codePoint <= 0x0e7f ? "base" : "other";
}

export function getSingleGraphemeFromText(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const segments = segmentGraphemes(trimmed).segments;
  return segments.length === 1 ? segments[0] : null;
}
