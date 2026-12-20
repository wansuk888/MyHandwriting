import { createSvgPage } from "./svg-document";
import type { StudioDocument, StudioPage } from "./document-layout";

export interface PdfPageInput {
  svg: string;
  widthPx: number;
  heightPx: number;
}

export function sanitizeFileName(value: string): string {
  const sanitized = value
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 64);
  return sanitized || "myhandwriting";
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createSvgBlob(svg: string): Blob {
  if (!svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')) {
    throw new Error("The SVG document is not a generated Studio vector page.");
  }
  return new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
}

export async function createPngBlob(
  svg: string,
  widthPx: number,
  heightPx: number,
): Promise<Blob> {
  if (
    !Number.isFinite(widthPx) ||
    !Number.isFinite(heightPx) ||
    widthPx <= 0 ||
    heightPx <= 0
  ) {
    throw new RangeError("PNG export dimensions must be positive numbers.");
  }

  const maximumDimension = 12000;
  const maximumPixels = 40000000;
  const scale = Math.min(
    3,
    maximumDimension / widthPx,
    maximumDimension / heightPx,
    Math.sqrt(maximumPixels / (widthPx * heightPx)),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(widthPx * scale));
  canvas.height = Math.max(1, Math.round(heightPx * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not create a PNG canvas.");

  const url = URL.createObjectURL(createSvgBlob(svg));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) throw new Error("The browser did not produce a PNG file.");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function createPdfBytes(
  pages: PdfPageInput[],
): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error("There are no pages to export.");

  const [{ jsPDF }] = await Promise.all([
    import("jspdf"),
    import("svg2pdf.js"),
  ]);
  const first = pages[0];
  const pointWidth = first.widthPx * 0.75;
  const pointHeight = first.heightPx * 0.75;
  const pdf = new jsPDF({
    unit: "pt",
    format: [pointWidth, pointHeight],
    orientation: pointWidth > pointHeight ? "landscape" : "portrait",
    compress: true,
    putOnlyUsedFonts: true,
  });

  const pdfWithSvg = pdf as typeof pdf & {
    svg: (
      element: SVGElement,
      options: { x: number; y: number; width: number; height: number },
    ) => Promise<unknown>;
  };

  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index];
    if (
      !Number.isFinite(page.widthPx) ||
      !Number.isFinite(page.heightPx) ||
      page.widthPx <= 0 ||
      page.heightPx <= 0
    ) {
      throw new RangeError("PDF page dimensions must be positive numbers.");
    }
    if (index > 0) {
      pdf.addPage(
        [page.widthPx * 0.75, page.heightPx * 0.75],
        page.widthPx > page.heightPx ? "landscape" : "portrait",
      );
    }

    const parsed = new DOMParser().parseFromString(page.svg, "image/svg+xml");
    if (parsed.querySelector("parsererror")) {
      throw new Error("The SVG page could not be parsed for PDF export.");
    }
    const root = parsed.documentElement;
    if (root.localName !== "svg" || root.namespaceURI !== "http://www.w3.org/2000/svg") {
      throw new Error("The PDF page is not a valid generated SVG document.");
    }

    await pdfWithSvg.svg(root as unknown as SVGElement, {
      x: 0,
      y: 0,
      width: page.widthPx * 0.75,
      height: page.heightPx * 0.75,
    });
  }

  return new Uint8Array(pdf.output("arraybuffer") as ArrayBuffer);
}

export async function exportStudioPdf(
  document: StudioDocument,
  filename: string,
): Promise<void> {
  const pages = document.pages.map((page) => ({
    svg: createSvgPage(document, page),
    widthPx: page.widthPx,
    heightPx: page.heightPx,
  }));
  const bytes = await createPdfBytes(pages);
  const pdfBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(pdfBuffer).set(bytes);
  downloadBlob(new Blob([pdfBuffer], { type: "application/pdf" }), filename);
}

export function createPageSvg(document: StudioDocument, page: StudioPage): string {
  return createSvgPage(document, page);
}
