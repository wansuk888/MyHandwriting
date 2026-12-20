import type { jsPDF } from "jspdf";

declare module "svg2pdf.js/dist/svg2pdf.es.js" {
  export function svg2pdf(
    element: Element,
    pdf: jsPDF,
    options?: {
      x?: number;
      y?: number;
      width?: number;
      height?: number;
      loadImages?: boolean | RegExp;
      loadExternalStyleSheets?: boolean;
      styleNonce?: string;
    },
  ): Promise<jsPDF>;
}
