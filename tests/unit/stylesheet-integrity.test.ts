import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("global stylesheet integrity", () => {
  it("loads Tailwind and retains the shared application shell and theme tokens", async () => {
    const css = await readFile("src/app/globals.css", "utf8");

    expect(css).toContain('@import "tailwindcss";');
    expect(css).toContain(":root {");
    expect(css).toContain('--bg:');
    expect(css).toContain('--text:');
    expect(css).toContain(".app-shell");
    expect(css).toContain(".sidebar");
    expect(css).toContain(".mobile-nav");
    expect(css).toContain(".page-stack");
  });

  it("retains styles for every implemented workspace", async () => {
    const css = await readFile("src/app/globals.css", "utf8");

    for (const selector of [
      ".collect-page",
      ".writing-canvas",
      ".library-page",
      ".thai-lab-page",
      ".thai-lab-render-controls",
      ".studio-page",
      ".cloud-sync-card",
      ".backup-card",
    ]) {
      expect(css).toContain(selector);
    }
  });

  it("retains responsive breakpoints and reduced-motion support", async () => {
    const css = await readFile("src/app/globals.css", "utf8");

    expect(css).toContain("@media (max-width: 639px)");
    expect(css).toContain("@media (max-width: 760px)");
    expect(css).toContain("@media (max-width: 1023px)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
