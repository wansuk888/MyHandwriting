// @vitest-environment happy-dom
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import type { StudioSettings } from "../../src/modules/studio/document-layout";
import { buildStudioDocument } from "../../src/modules/studio/document-layout";
import { createPageSvg } from "../../src/modules/studio/export";
import { createPdfBytes } from "../../src/modules/studio/export";
import { createThaiShaper } from "../../src/modules/text/harfbuzz-thai";
import type { RendererDataset } from "../../src/modules/renderer/types";

const settings: StudioSettings = {
  mode: "clean",
  seed: 89123,
  variationAmount: 0,
  paperSize: "a4",
  customWidthMm: 210,
  customHeightMm: 297,
  marginTopMm: 20,
  marginRightMm: 20,
  marginBottomMm: 20,
  marginLeftMm: 20,
  fontSizePx: 26,
  lineHeight: 1.8,
  letterSpacingPx: 0,
};
const dataset: RendererDataset = { revision: 11, samples: [] };

describe("Studio PDF export", () => {
  it("creates a valid vector PDF from an actual Thai-shaped run with stacked marks", async () => {
    const bytes = await readFile("public/fonts/NotoSansThai_400Regular.ttf");
    const shaper = await createThaiShaper(new Uint8Array(bytes));
    const document = buildStudioDocument(
      "กุ้ สวัสดี 123!",
      shaper,
      dataset,
      settings,
    );
    const glyphs = document.pages[0].lines[0].glyphs;

    expect(glyphs.some((entry) => entry.glyph.sourceCharacter === "ุ")).toBe(true);
    expect(glyphs.some((entry) => entry.glyph.sourceCharacter === "้")).toBe(true);
    expect(glyphs.some((entry) => entry.glyph.sourceCharacter === "ก")).toBe(true);

    const svg = createPageSvg(document, document.pages[0]);
    expect(svg).toContain("transform=");
    const pdfBytes = await createPdfBytes([
      { svg, widthPx: document.pages[0].widthPx, heightPx: document.pages[0].heightPx },
    ]);
    const header = new TextDecoder().decode(pdfBytes.slice(0, 8));

    expect(header.startsWith("%PDF-")).toBe(true);
    expect(pdfBytes.byteLength).toBeGreaterThan(800);
  });

  it("creates a multipage PDF when the input includes multiple page vectors", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300" viewBox="0 0 200 300"><path d="M 10 10 L 190 290" stroke="#202020" fill="none"/></svg>';
    const bytes = await createPdfBytes([
      { svg, widthPx: 200, heightPx: 300 },
      { svg, widthPx: 200, heightPx: 300 },
    ]);
    const output = new TextDecoder().decode(bytes);

    expect(output.startsWith("%PDF-")).toBe(true);
    expect(output).toContain("/Count 2");
  });

  it("rejects an empty page list", async () => {
    await expect(createPdfBytes([])).rejects.toThrow("no pages");
  });
});
