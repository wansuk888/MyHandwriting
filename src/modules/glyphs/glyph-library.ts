import type {
  CompositionSample,
  GlyphCatalog,
  GlyphCategory,
  GlyphSample,
  GlyphSampleStatus,
  GlyphScript,
} from "./glyph-types";

export type CoverageLevel = "missing" | "low" | "adequate";
export type CoverageFilter = CoverageLevel | "all";
export type GlyphSampleStatusFilter = GlyphSampleStatus | "all";

export interface GlyphLibraryFilters {
  script: GlyphScript | "all";
  category: GlyphCategory | "all";
  status: GlyphSampleStatusFilter;
  coverage: CoverageFilter;
  search: string;
}

export interface GlyphLibraryRow {
  glyph: GlyphCatalog;
  samples: GlyphSample[];
  activeSampleCount: number;
  randomPoolCount: number;
  coverage: CoverageLevel;
}

export interface GlyphCoverageSummary {
  totalGlyphs: number;
  adequateGlyphs: number;
  lowGlyphs: number;
  missingGlyphs: number;
  activeSamples: number;
  randomPoolSamples: number;
}

export interface CompositionCoverageSummary {
  activeSamples: number;
  distinctTexts: number;
  latestSamples: CompositionSample[];
}

export const DEFAULT_ADEQUATE_SAMPLE_THRESHOLD = 5;

export function isCoverageSample(sample: GlyphSample): boolean {
  return sample.status === "active" && sample.deletedAt == null;
}

export function isRandomPoolEligible(sample: GlyphSample): boolean {
  return (
    isCoverageSample(sample) &&
    Number.isFinite(sample.randomWeight) &&
    sample.randomWeight > 0
  );
}

export function getCoverageLevel(
  activeSampleCount: number,
  adequateSampleThreshold: number,
): CoverageLevel {
  if (activeSampleCount <= 0) return "missing";
  const threshold = Number.isFinite(adequateSampleThreshold)
    ? Math.max(1, Math.floor(adequateSampleThreshold))
    : DEFAULT_ADEQUATE_SAMPLE_THRESHOLD;
  return activeSampleCount >= threshold ? "adequate" : "low";
}

export function getEffectiveSampleStatus(sample: GlyphSample): GlyphSampleStatus {
  return sample.status === "deleted" || sample.deletedAt != null
    ? "deleted"
    : sample.status;
}

export function buildGlyphLibraryRows(
  glyphs: GlyphCatalog[],
  samples: GlyphSample[],
  adequateSampleThreshold = DEFAULT_ADEQUATE_SAMPLE_THRESHOLD,
): GlyphLibraryRow[] {
  const samplesByGlyph = new Map<string, GlyphSample[]>();
  for (const sample of samples) {
    const group = samplesByGlyph.get(sample.glyphId) ?? [];
    group.push(sample);
    samplesByGlyph.set(sample.glyphId, group);
  }

  return glyphs
    .map((glyph) => {
      const glyphSamples = samplesByGlyph.get(glyph.id) ?? [];
      const activeSamples = glyphSamples.filter(isCoverageSample);
      return {
        glyph,
        samples: glyphSamples,
        activeSampleCount: activeSamples.length,
        randomPoolCount: activeSamples.filter(isRandomPoolEligible).length,
        coverage: getCoverageLevel(activeSamples.length, adequateSampleThreshold),
      };
    })
    .sort((left, right) =>
      left.glyph.codePoint.localeCompare(right.glyph.codePoint, undefined, {
        numeric: true,
      }),
    );
}

export function filterGlyphLibraryRows(
  rows: GlyphLibraryRow[],
  filters: GlyphLibraryFilters,
): GlyphLibraryRow[] {
  const query = filters.search.trim().normalize("NFC").toLocaleLowerCase();

  return rows.filter((row) => {
    if (filters.script !== "all" && row.glyph.script !== filters.script) {
      return false;
    }
    if (filters.category !== "all" && row.glyph.category !== filters.category) {
      return false;
    }
    if (filters.coverage !== "all" && row.coverage !== filters.coverage) {
      return false;
    }
    if (
      filters.status !== "all" &&
      !row.samples.some((sample) => getEffectiveSampleStatus(sample) === filters.status)
    ) {
      return false;
    }
    if (!query) return true;

    const searchable = [
      row.glyph.character,
      row.glyph.codePoint,
      row.glyph.script,
      row.glyph.category,
      row.glyph.markClass ?? "",
    ]
      .join(" ")
      .normalize("NFC")
      .toLocaleLowerCase();

    return searchable.includes(query);
  });
}

export function summarizeGlyphCoverage(
  rows: GlyphLibraryRow[],
): GlyphCoverageSummary {
  return rows.reduce<GlyphCoverageSummary>(
    (summary, row) => {
      summary.totalGlyphs += 1;
      summary.activeSamples += row.activeSampleCount;
      summary.randomPoolSamples += row.randomPoolCount;

      if (row.coverage === "adequate") summary.adequateGlyphs += 1;
      if (row.coverage === "low") summary.lowGlyphs += 1;
      if (row.coverage === "missing") summary.missingGlyphs += 1;

      return summary;
    },
    {
      totalGlyphs: 0,
      adequateGlyphs: 0,
      lowGlyphs: 0,
      missingGlyphs: 0,
      activeSamples: 0,
      randomPoolSamples: 0,
    },
  );
}

export function summarizeCompositionCoverage(
  compositions: CompositionSample[],
): CompositionCoverageSummary {
  const activeSamples = compositions
    .filter(
      (sample) =>
        sample.status === "active" &&
        sample.deletedAt == null &&
        sample.normalizedText.trim().length > 0,
    )
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  const distinctTexts = new Set(
    activeSamples.map((sample) =>
      (sample.normalizedText || sample.text).trim().normalize("NFC"),
    ),
  );

  return {
    activeSamples: activeSamples.length,
    distinctTexts: distinctTexts.size,
    latestSamples: activeSamples.slice(0, 8),
  };
}
