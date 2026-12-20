import type { RenderManifest } from "../glyphs/glyph-types";
import type { ThaiShaper } from "../text/harfbuzz-thai";
import { segmentGraphemes } from "../text/unicode";
import { renderShapedText } from "../renderer/handwriting-renderer";
import { stableHash32 } from "../renderer/prng";
import type {
  RenderCoverageEntry,
  RenderedGlyph,
  RendererConfig,
  RendererDataset,
  RendererMode,
} from "../renderer/types";

export type StudioPaperSize = "auto" | "a4" | "letter" | "custom";

export interface StudioSettings extends RendererConfig {
  paperSize: StudioPaperSize;
  customWidthMm: number;
  customHeightMm: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  fontSizePx: number;
  lineHeight: number;
  letterSpacingPx: number;
  variationAmount: number;
}

export interface StudioLine {
  text: string;
  baselineY: number;
  upem: number;
  glyphs: RenderedGlyph[];
}

export interface StudioPage {
  index: number;
  widthPx: number;
  heightPx: number;
  lines: StudioLine[];
}

export interface StudioDocument {
  sourceText: string;
  settings: StudioSettings;
  widthPx: number;
  heightPx: number;
  pages: StudioPage[];
  coverage: {
    glyphCount: number;
    handwritingGlyphCount: number;
    fallbackGlyphCount: number;
    unmappedGlyphCount: number;
    missingSampleGlyphCount: number;
    entries: RenderCoverageEntry[];
  };
  manifest: RenderManifest;
}

const PX_PER_MM = 96 / 25.4;
const A4 = { widthMm: 210, heightMm: 297 };
const LETTER = { widthMm: 215.9, heightMm: 279.4 };
const MAX_PAGES = 100;

export function millimetersToPixels(value: number): number {
  return value * PX_PER_MM;
}

export function getPaperDimensions(settings: StudioSettings): {
  widthPx: number;
  heightPx: number;
  widthMm: number;
  heightMm: number;
} {
  let dimensions: { widthMm: number; heightMm: number };

  switch (settings.paperSize) {
    case "a4":
      dimensions = A4;
      break;
    case "letter":
      dimensions = LETTER;
      break;
    case "custom":
      dimensions = {
        widthMm: settings.customWidthMm,
        heightMm: settings.customHeightMm,
      };
      break;
    case "auto":
      dimensions = { ...A4 };
      break;
    default:
      throw new Error("Unsupported paper size.");
  }

  return {
    ...dimensions,
    widthPx: millimetersToPixels(dimensions.widthMm),
    heightPx: millimetersToPixels(dimensions.heightMm),
  };
}

function validateSettings(settings: StudioSettings): void {
  const numericRanges: Array<[number, number, number, string]> = [
    [settings.fontSizePx, 8, 96, "Font size"],
    [settings.lineHeight, 1, 3, "Line height"],
    [settings.letterSpacingPx, -2, 12, "Letter spacing"],
    [settings.variationAmount, 0, 100, "Variation amount"],
    [settings.marginTopMm, 0, 80, "Top margin"],
    [settings.marginRightMm, 0, 80, "Right margin"],
    [settings.marginBottomMm, 0, 80, "Bottom margin"],
    [settings.marginLeftMm, 0, 80, "Left margin"],
  ];

  for (const [value, minimum, maximum, label] of numericRanges) {
    if (!Number.isFinite(value) || value < minimum || value > maximum) {
      throw new RangeError(label + " is outside the supported range.");
    }
  }

  if (settings.paperSize === "custom") {
    if (
      !Number.isFinite(settings.customWidthMm) ||
      settings.customWidthMm < 80 ||
      settings.customWidthMm > 500 ||
      !Number.isFinite(settings.customHeightMm) ||
      settings.customHeightMm < 80 ||
      settings.customHeightMm > 700
    ) {
      throw new RangeError("Custom paper dimensions must be between 80 and 500 mm wide and 80 and 700 mm high.");
    }
  }

  if (!Number.isSafeInteger(settings.seed) || settings.seed < 0 || settings.seed > 0xffffffff) {
    throw new RangeError("Seed must be an unsigned 32-bit integer.");
  }
}

function wrapParagraph(
  paragraph: string,
  shaper: ThaiShaper,
  maximumWidthPx: number,
  settings: StudioSettings,
): string[] {
  if (paragraph.length === 0) return [""];

  const graphemes = segmentGraphemes(paragraph).segments;
  const lines: string[] = [];
  const widthCache = new Map<string, number>();
  let current = "";
  let currentWidth = 0;

  for (const grapheme of graphemes) {
    let shapedWidth = widthCache.get(grapheme);
    if (shapedWidth === undefined) {
      shapedWidth = Math.max(
        0,
        (shaper.shape(grapheme).totalAdvanceX / shaper.upem) * settings.fontSizePx,
      );
      widthCache.set(grapheme, shapedWidth);
    }
    const spacing = current.length > 0 ? settings.letterSpacingPx : 0;

    if (
      current.length > 0 &&
      currentWidth + spacing + shapedWidth > maximumWidthPx
    ) {
      lines.push(current);
      current = "";
      currentWidth = 0;
    }

    if (current.length > 0) currentWidth += settings.letterSpacingPx;
    current += grapheme;
    currentWidth += shapedWidth;
  }

  if (current.length > 0 || lines.length === 0) lines.push(current);
  return lines;
}

export function wrapStudioText(
  text: string,
  shaper: ThaiShaper,
  maximumWidthPx: number,
  settings: StudioSettings,
): string[] {
  const paragraphs = text.replace(/\r\n?/gu, "\n").split("\n");
  return paragraphs.flatMap((paragraph) =>
    wrapParagraph(paragraph, shaper, maximumWidthPx, settings),
  );
}

function applyLetterSpacing(
  glyphs: RenderedGlyph[],
  letterSpacingPx: number,
  fontSizePx: number,
  upem: number,
): RenderedGlyph[] {
  if (letterSpacingPx === 0 || glyphs.length === 0) return glyphs;

  const clusters = Array.from(new Set(glyphs.map((item) => item.glyph.cluster)));
  const clusterOrder = new Map(clusters.map((cluster, index) => [cluster, index]));
  const spacingUnits = (letterSpacingPx / fontSizePx) * upem;

  return glyphs.map((item) => ({
    ...item,
    originX:
      item.originX +
      (clusterOrder.get(item.glyph.cluster) ?? 0) * spacingUnits,
  }));
}

export function buildStudioDocument(
  sourceText: string,
  shaper: ThaiShaper,
  dataset: RendererDataset,
  settings: StudioSettings,
): StudioDocument {
  if (!sourceText.trim()) {
    throw new Error("Enter text before creating a preview.");
  }

  validateSettings(settings);
  const dimensions = getPaperDimensions(settings);
  const marginTopPx = millimetersToPixels(settings.marginTopMm);
  const marginRightPx = millimetersToPixels(settings.marginRightMm);
  const marginBottomPx = millimetersToPixels(settings.marginBottomMm);
  const marginLeftPx = millimetersToPixels(settings.marginLeftMm);
  const maximumWidthPx = dimensions.widthPx - marginLeftPx - marginRightPx;

  if (maximumWidthPx < 80) {
    throw new RangeError("Page margins leave too little printable width.");
  }

  const wrappedLines = wrapStudioText(
    sourceText,
    shaper,
    maximumWidthPx,
    settings,
  );
  const lineHeightPx = settings.fontSizePx * settings.lineHeight;
  const contentHeightPx =
    dimensions.heightPx - marginTopPx - marginBottomPx;
  const linesPerPage = Math.max(
    1,
    Math.floor((contentHeightPx - settings.fontSizePx) / lineHeightPx) + 1,
  );
  const pageHeightPx =
    settings.paperSize === "auto"
      ? Math.max(
          dimensions.heightPx,
          marginTopPx +
            marginBottomPx +
            settings.fontSizePx +
            Math.max(0, wrappedLines.length - 1) * lineHeightPx,
        )
      : dimensions.heightPx;
  const pageCapacity =
    settings.paperSize === "auto" ? wrappedLines.length : linesPerPage;
  const pageCount = Math.ceil(wrappedLines.length / pageCapacity);

  if (pageCount > MAX_PAGES) {
    throw new RangeError("This text is too long to render in one document (maximum 100 pages).");
  }

  const pages: StudioPage[] = [];
  const coverageEntries: RenderCoverageEntry[] = [];
  const selectedSampleIds = new Set<string>();
  let glyphCount = 0;
  let handwritingGlyphCount = 0;
  let fallbackGlyphCount = 0;
  let unmappedGlyphCount = 0;
  let missingSampleGlyphCount = 0;
  let globalGlyphIndex = 0;

  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const pageLines = wrappedLines.slice(
      pageIndex * pageCapacity,
      (pageIndex + 1) * pageCapacity,
    );
    const lines: StudioLine[] = [];

    for (let lineIndex = 0; lineIndex < pageLines.length; lineIndex += 1) {
      const lineText = pageLines[lineIndex];
      const documentLineIndex = pageIndex * pageCapacity + lineIndex;
      const baselineY =
        marginTopPx + settings.fontSizePx + lineIndex * lineHeightPx;

      if (!lineText) {
        lines.push({ text: "", baselineY, upem: shaper.upem, glyphs: [] });
        continue;
      }

      const shaped = shaper.shape(lineText);
      const lineSeed = stableHash32(settings.seed + ":studio-line:" + documentLineIndex);
      const rendered = renderShapedText(shaped, dataset, {
        mode: settings.mode,
        seed: lineSeed,
        variationAmount: settings.variationAmount,
      });
      const glyphs = applyLetterSpacing(
        rendered.glyphs,
        settings.letterSpacingPx,
        settings.fontSizePx,
        shaper.upem,
      );

      lines.push({
        text: lineText,
        baselineY,
        upem: shaper.upem,
        glyphs,
      });

      glyphCount += rendered.coverage.glyphCount;
      handwritingGlyphCount += rendered.coverage.handwritingGlyphCount;
      fallbackGlyphCount += rendered.coverage.fallbackGlyphCount;
      unmappedGlyphCount += rendered.coverage.unmappedGlyphCount;
      missingSampleGlyphCount += rendered.coverage.missingSampleGlyphCount;

      for (const sampleId of rendered.manifest.sampleIds) {
        selectedSampleIds.add(sampleId);
      }

      for (const entry of rendered.coverage.entries) {
        coverageEntries.push({
          ...entry,
          index: globalGlyphIndex,
        });
        globalGlyphIndex += 1;
      }
    }

    pages.push({
      index: pageIndex,
      widthPx: dimensions.widthPx,
      heightPx: pageHeightPx,
      lines,
    });
  }

  const manifest: RenderManifest = {
    seed: settings.seed,
    datasetRevision: dataset.revision,
    sampleIds: Array.from(selectedSampleIds),
    config: {
      mode: settings.mode,
      variationAmount: settings.variationAmount,
      fontSizePx: settings.fontSizePx,
      lineHeight: settings.lineHeight,
      letterSpacingPx: settings.letterSpacingPx,
      paperSize: settings.paperSize,
      customWidthMm: settings.customWidthMm,
      customHeightMm: settings.customHeightMm,
      marginTopMm: settings.marginTopMm,
      marginRightMm: settings.marginRightMm,
      marginBottomMm: settings.marginBottomMm,
      marginLeftMm: settings.marginLeftMm,
    },
  };

  return {
    sourceText,
    settings: { ...settings },
    widthPx: dimensions.widthPx,
    heightPx: pageHeightPx,
    pages,
    coverage: {
      glyphCount,
      handwritingGlyphCount,
      fallbackGlyphCount,
      unmappedGlyphCount,
      missingSampleGlyphCount,
      entries: coverageEntries,
    },
    manifest,
  };
}
