import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  buildStudioDocument,
  getPaperDimensions,
  wrapStudioText,
  type StudioSettings,
} from "../../src/modules/studio/document-layout";
import { createPageSvg } from "../../src/modules/studio/export";
import type { ThaiShaper, ThaiShapingResult } from "../../src/modules/text/harfbuzz-thai";
import { createThaiShaper } from "../../src/modules/text/harfbuzz-thai";
import type { RendererDataset } from "../../src/modules/renderer/types";

const defaults: StudioSettings = {
  mode: "clean",
  seed: 20261220,
  variationAmount: 0,
  paperSize: "a4",
  customWidthMm: 210,
  customHeightMm: 297,
  marginTopMm: 20,
  marginRightMm: 20,
  marginBottomMm: 20,
  marginLeftMm: 20,
  fontSizePx: 24,
  lineHeight: 1.7,
  letterSpacingPx: 0,
};

const emptyDataset: RendererDataset = { revision: 17, samples: [] };

function createMeasuringShaper(): ThaiShaper {
  return {
    upem: 1000,
    shape(value: string): ThaiShapingResult {
      return {
        originalText: value,
        normalizedText: value.normalize("NFC"),
        segmentationMethod: "intl-segmenter",
        graphemes: Array.from(value),
        upem: 1000,
        glyphs: [],
        clusterMapValid: true,
        sourceCoverageComplete: true,
        totalAdvanceX: Array.from(value).length * 500,
        totalAdvanceY: 0,
      };
    },
  };
}

describe("Studio document layout", () => {
  it("calculates A4 and custom page dimensions in CSS pixels without changing their aspect ratio", () => {
    const a4 = getPaperDimensions(defaults);
    expect(a4.widthMm).toBe(210);
    expect(a4.heightMm).toBe(297);
    expect(a4.widthPx).toBeCloseTo(793.7, 0);
    expect(a4.heightPx).toBeCloseTo(1122.5, 0);

    const custom = getPaperDimensions({
      ...defaults,
      paperSize: "custom",
      customWidthMm: 120,
      customHeightMm: 180,
    });
    expect(custom.widthPx / custom.heightPx).toBeCloseTo(2 / 3, 5);
  });

  it("wraps Unicode graphemes, retains explicit newlines and produces multiple pages for long text", () => {
    const shaper = createMeasuringShaper();
    const wrapped = wrapStudioText(
      "ภาษาไทย\nHello 123!",
      shaper,
      100,
      defaults,
    );
    expect(wrapped.join("\n")).toContain("\n");
    expect(wrapped.length).toBeGreaterThan(2);

    const longText = "A".repeat(5000);
    const document = buildStudioDocument(
      longText,
      shaper,
      emptyDataset,
      defaults,
    );
    expect(document.pages.length).toBeGreaterThan(1);
    expect(document.pages.length).toBeLessThanOrEqual(100);
    expect(document.pages.every((page) => page.widthPx > 0 && page.heightPx > 0)).toBe(true);
  });

  it("uses a continuous-height page for Auto paper", () => {
    const document = buildStudioDocument(
      "A".repeat(120),
      createMeasuringShaper(),
      emptyDataset,
      { ...defaults, paperSize: "auto" },
    );
    expect(document.pages).toHaveLength(1);
    expect(document.pages[0].heightPx).toBeGreaterThan(1122);
  });

  it("rejects empty text and unsupported layout values", () => {
    expect(() =>
      buildStudioDocument("  \n ", createMeasuringShaper(), emptyDataset, defaults),
    ).toThrow("Enter text");

    expect(() =>
      buildStudioDocument("Hello", createMeasuringShaper(), emptyDataset, {
        ...defaults,
        fontSizePx: 250,
      }),
    ).toThrow("Font size");
  });

  it("repeats the same fixed-seed manifest for the same text, config and dataset revision", () => {
    const shaper = createMeasuringShaper();
    const first = buildStudioDocument("Sample 123", shaper, emptyDataset, defaults);
    const second = buildStudioDocument("Sample 123", shaper, emptyDataset, defaults);
    expect(second.manifest).toEqual(first.manifest);
    expect(second.pages).toEqual(first.pages);
  });

  it("shapes Thai base and stacked marks as one line and preserves HarfBuzz offsets in the layout", async () => {
    const bytes = await readFile("public/fonts/NotoSansThai_400Regular.ttf");
    const shaper = await createThaiShaper(new Uint8Array(bytes));
    const document = buildStudioDocument("กุ้", shaper, emptyDataset, defaults);
    const glyphs = document.pages[0].lines[0].glyphs;

    expect(glyphs.map((entry) => entry.glyph.sourceCharacter)).toEqual(
      expect.arrayContaining(["ก", "ุ", "้"]),
    );
    const base = glyphs.find((entry) => entry.glyph.sourceCharacter === "ก");
    const below = glyphs.find((entry) => entry.glyph.sourceCharacter === "ุ");
    const above = glyphs.find((entry) => entry.glyph.sourceCharacter === "้");
    expect(base).toBeDefined();
    expect(below).toBeDefined();
    expect(above).toBeDefined();
    expect(below!.originX - base!.originX).toBe(
      below!.glyph.xOffset - base!.glyph.xOffset,
    );
    expect(above!.originX - base!.originX).toBe(
      above!.glyph.xOffset - base!.glyph.xOffset,
    );
    expect(below!.originY - base!.originY).toBe(
      below!.glyph.yOffset - base!.glyph.yOffset,
    );
    expect(above!.originY - base!.originY).toBe(
      above!.glyph.yOffset - base!.glyph.yOffset,
    );
    expect(document.coverage.fallbackGlyphCount).toBeGreaterThan(0);
  });

  it("does not inject pasted text into SVG markup", () => {
    const hostileText = '<script>alert("not markup")</script>';
    const document = buildStudioDocument(
      hostileText,
      createMeasuringShaper(),
      emptyDataset,
      defaults,
    );
    const svg = createPageSvg(document, document.pages[0]);

    expect(svg).toContain("<svg ");
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("alert(");
    expect(svg).not.toContain(hostileText);
  });
});
