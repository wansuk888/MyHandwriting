import type { StudioDocument, StudioPage } from "./document-layout";

function number(value: number): string {
  if (!Number.isFinite(value)) throw new Error("SVG geometry contains a non-finite number.");
  return String(Math.round(value * 1000) / 1000);
}

function safePath(value: string): string {
  if (!value || value.length > 200000) return "";
  return /^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\s-]+$/u.test(value) ? value : "";
}

function safeColor(value: string): string {
  return /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/iu.test(value) ? value : "#202020";
}

function pointsToPath(points: Array<{ x: number; y: number }>): string {
  return points
    .map((point, index) =>
      (index === 0 ? "M " : "L ") + number(point.x) + " " + number(point.y),
    )
    .join(" ");
}

export function createSvgPage(
  document: StudioDocument,
  page: StudioPage,
): string {
  const scale = document.settings.fontSizePx / 1;
  const left = document.settings.marginLeftMm * (96 / 25.4);
  const elements: string[] = [];

  for (const line of page.lines) {
    for (const placement of line.glyphs) {
      const { glyph } = placement;
      const transform =
        "translate(" +
        number(left + placement.originX * (scale / line.upem)) +
        " " +
        number(line.baselineY - placement.originY * (scale / line.upem)) +
        ") scale(" +
        number(scale / line.upem) +
        " " +
        number(-scale / line.upem) +
        ")";

      if (placement.sample && placement.strokes.length > 0) {
        const paths = placement.strokes.flatMap((stroke) => {
          const d = pointsToPath(stroke.points);
          if (!d) return [];
          return [
            '<path d="' +
              d +
              '" fill="none" stroke="' +
              safeColor(stroke.color) +
              '" stroke-width="' +
              number(Math.max(0.25, stroke.width)) +
              '" stroke-linecap="round" stroke-linejoin="round"/>',
          ];
        });
        elements.push('<g transform="' + transform + '">' + paths.join("") + "</g>");
      } else {
        const d = safePath(glyph.path);
        if (d) {
          elements.push(
            '<g transform="' +
              transform +
              '"><path d="' +
              d +
              '" fill="#202020"/></g>',
          );
        }
      }
    }
  }

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    number(page.widthPx) +
    '" height="' +
    number(page.heightPx) +
    '" viewBox="0 0 ' +
    number(page.widthPx) +
    " " +
    number(page.heightPx) +
    '" preserveAspectRatio="xMidYMid meet">' +
    '<rect x="0" y="0" width="100%" height="100%" fill="#ffffff"/>' +
    elements.join("") +
    "</svg>"
  );
}
