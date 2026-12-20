"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Download,
  FileImage,
  FileText,
  Save,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/ui/states";
import type { RenderProject } from "@/modules/glyphs/glyph-types";
import { createIsoTimestamp, createUuid } from "@/modules/storage/id";
import { DexieRenderProjectRepository } from "@/modules/storage/repositories";
import {
  createThaiShaper,
  type ThaiShaper,
} from "@/modules/text";
import { loadRendererDataset } from "@/modules/renderer";
import {
  buildStudioDocument,
  getPaperDimensions,
  millimetersToPixels,
  type StudioDocument,
  type StudioPaperSize,
  type StudioSettings,
} from "@/modules/studio";
import {
  createPageSvg,
  createPngBlob,
  createSvgBlob,
  downloadBlob,
  exportStudioPdf,
  sanitizeFileName,
} from "@/modules/studio/export";

const FONT_URL = "/fonts/NotoSansThai_400Regular.ttf";
type SeedMode = "auto" | "fixed";
type ExportFormat = "png" | "svg" | "pdf";

const DEFAULT_SETTINGS: StudioSettings = {
  mode: "natural",
  variationAmount: 60,
  seed: 20261220,
  paperSize: "a4",
  customWidthMm: 210,
  customHeightMm: 297,
  marginTopMm: 20,
  marginRightMm: 20,
  marginBottomMm: 20,
  marginLeftMm: 20,
  fontSizePx: 26,
  lineHeight: 1.8,
  letterSpacingPx: 0.4,
};

const MODE_LABELS: Record<StudioSettings["mode"], string> = {
  natural: "Natural",
  realistic: "Realistic",
  clean: "Clean",
  random: "Random",
  consistent: "Consistent",
};

function createAutoSeed(): number {
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return values[0];
  }
  return Math.floor(Math.random() * 0xffffffff);
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function restoreSettings(
  config: Record<string, unknown>,
  seed: number,
): StudioSettings {
  const restored: StudioSettings = { ...DEFAULT_SETTINGS, seed };
  const modes = ["natural", "realistic", "clean", "random", "consistent"];
  const papers = ["auto", "a4", "letter", "custom"];

  if (typeof config.mode === "string" && modes.includes(config.mode)) {
    restored.mode = config.mode as StudioSettings["mode"];
  }
  if (typeof config.paperSize === "string" && papers.includes(config.paperSize)) {
    restored.paperSize = config.paperSize as StudioPaperSize;
  }

  const numericKeys: Array<keyof Pick<
    StudioSettings,
    | "variationAmount"
    | "customWidthMm"
    | "customHeightMm"
    | "marginTopMm"
    | "marginRightMm"
    | "marginBottomMm"
    | "marginLeftMm"
    | "fontSizePx"
    | "lineHeight"
    | "letterSpacingPx"
  >> = [
    "variationAmount",
    "customWidthMm",
    "customHeightMm",
    "marginTopMm",
    "marginRightMm",
    "marginBottomMm",
    "marginLeftMm",
    "fontSizePx",
    "lineHeight",
    "letterSpacingPx",
  ];

  for (const key of numericKeys) {
    const value = config[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      Object.assign(restored, { [key]: value });
    }
  }
  return restored;
}

function safeColor(value: string): string {
  return /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/iu.test(value) ? value : "#202020";
}

function strokePath(points: Array<{ x: number; y: number }>): string {
  return points
    .map((point, index) =>
      (index === 0 ? "M " : "L ") + point.x + " " + point.y,
    )
    .join(" ");
}

function StudioPaperPreview({
  document,
  pageIndex,
  zoom,
}: {
  document: StudioDocument;
  pageIndex: number;
  zoom: number;
}) {
  const page = document.pages[pageIndex];
  if (!page) return null;

  const unitScale = document.settings.fontSizePx;
  const left = millimetersToPixels(document.settings.marginLeftMm);

  return (
    <svg
      aria-label={"Paper preview, page " + (pageIndex + 1)}
      className="studio-paper-svg"
      height={page.heightPx * zoom}
      role="img"
      viewBox={"0 0 " + page.widthPx + " " + page.heightPx}
      width={page.widthPx * zoom}
    >
      <rect fill="#ffffff" height={page.heightPx} width={page.widthPx} x="0" y="0" />
      {page.lines.map((line, lineIndex) =>
        line.glyphs.map((placement, glyphIndex) => {
          const { glyph } = placement;
          const transform =
            "translate(" +
            (left + placement.originX * (unitScale / line.upem)) +
            " " +
            (line.baselineY - placement.originY * (unitScale / line.upem)) +
            ") scale(" +
            (unitScale / line.upem) +
            " " +
            (-unitScale / line.upem) +
            ")";

          return (
            <g key={lineIndex + "-" + glyph.glyphId + "-" + glyph.cluster + "-" + glyphIndex} transform={transform}>
              {placement.sample && placement.strokes.length > 0 ? (
                placement.strokes.map((stroke, strokeIndex) => (
                  <path
                    d={strokePath(stroke.points)}
                    fill="none"
                    key={strokeIndex}
                    stroke={safeColor(stroke.color)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={stroke.width}
                  />
                ))
              ) : glyph.path ? (
                <path d={glyph.path} fill="#202020" />
              ) : null}
            </g>
          );
        }),
      )}
    </svg>
  );
}

export function HandwritingStudio() {
  const [shaper, setShaper] = useState<ThaiShaper | null>(null);
  const [loading, setLoading] = useState(true);
  const [initializationError, setInitializationError] = useState("");
  const [text, setText] = useState("");
  const [title, setTitle] = useState("Untitled Studio Project");
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const [seedMode, setSeedMode] = useState<SeedMode>("auto");
  const [document, setDocument] = useState<StudioDocument | null>(null);
  const [savedProject, setSavedProject] = useState<RenderProject | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [zoom, setZoom] = useState(0.5);
  const [rendering, setRendering] = useState(false);
  const [renderStage, setRenderStage] = useState("");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let cancelled = false;

    const initialize = async () => {
      try {
        const response = await fetch(FONT_URL);
        if (!response.ok) {
          throw new Error("The local Thai reference font could not be loaded.");
        }
        const engine = await createThaiShaper(await response.arrayBuffer());
        const repository = new DexieRenderProjectRepository();
        const latest = await repository.getLatest();

        if (cancelled) return;
        setShaper(engine);

        if (latest) {
          const restoredSettings = restoreSettings(latest.renderConfig, latest.seed);
          setSettings(restoredSettings);
          setText(latest.sourceText);
          setTitle(latest.title);
          setSavedProject(latest);
          setSeedMode(
            latest.renderConfig.seedMode === "auto" ? "auto" : "fixed",
          );

          if (latest.sourceText.trim()) {
            const dataset = await loadRendererDataset();
            const restoredDocument = buildStudioDocument(
              latest.sourceText,
              engine,
              dataset,
              restoredSettings,
            );
            if (cancelled) return;
            setDocument(restoredDocument);
          }
        }
        setLoading(false);
      } catch (loadError) {
        if (cancelled) return;
        setInitializationError(
          loadError instanceof Error
            ? loadError.message
            : "Studio could not be initialized.",
        );
        setLoading(false);
      }
    };

    void initialize();
    return () => {
      cancelled = true;
    };
  }, []);

  const currentPage = useMemo(
    () => (document ? document.pages[pageIndex] ?? null : null),
    [document, pageIndex],
  );

  const previewIsStale = Boolean(
    document &&
      (document.sourceText !== text ||
        document.settings.mode !== settings.mode ||
        document.settings.variationAmount !== settings.variationAmount ||
        document.settings.paperSize !== settings.paperSize ||
        document.settings.customWidthMm !== settings.customWidthMm ||
        document.settings.customHeightMm !== settings.customHeightMm ||
        document.settings.marginTopMm !== settings.marginTopMm ||
        document.settings.marginRightMm !== settings.marginRightMm ||
        document.settings.marginBottomMm !== settings.marginBottomMm ||
        document.settings.marginLeftMm !== settings.marginLeftMm ||
        document.settings.fontSizePx !== settings.fontSizePx ||
        document.settings.lineHeight !== settings.lineHeight ||
        document.settings.letterSpacingPx !== settings.letterSpacingPx ||
        (seedMode === "fixed" && document.manifest.seed !== settings.seed)),
  );

  const updateNumber = (key: keyof StudioSettings, value: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    setSettings((current) => ({ ...current, [key]: parsed }));
  };

  const handleRender = async () => {
    if (!shaper) return;
    if (!text.trim()) {
      setError("Enter or paste some text before rendering.");
      return;
    }
    if (text.length > 8000) {
      setError("Text is too long. Keep a Studio document below 8,000 characters.");
      return;
    }

    setRendering(true);
    setError("");
    setSuccess("");
    try {
      setRenderStage("Loading local handwriting samples…");
      await nextFrame();
      const dataset = await loadRendererDataset();

      setRenderStage("Shaping Thai and Latin text…");
      await nextFrame();
      const nextSeed = seedMode === "auto" ? createAutoSeed() : settings.seed;
      const renderSettings = { ...settings, seed: nextSeed };

      setRenderStage("Laying out paper and glyph positions…");
      await nextFrame();
      const nextDocument = buildStudioDocument(
        text,
        shaper,
        dataset,
        renderSettings,
      );

      setSettings(renderSettings);
      setDocument(nextDocument);
      setPageIndex(0);
      setSuccess("Preview updated locally.");
    } catch (renderError) {
      setError(
        renderError instanceof Error
          ? renderError.message
          : "Studio could not render this document.",
      );
    } finally {
      setRendering(false);
      setRenderStage("");
    }
  };

  const handleSaveProject = async () => {
    if (!document || previewIsStale) {
      setError("Create a current preview before saving the project.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const now = createIsoTimestamp();
      const project: RenderProject = {
        id: savedProject?.id ?? createUuid(),
        title: title.trim() || "Untitled Studio Project",
        sourceText: text,
        renderConfig: {
          ...document.settings,
          seedMode,
        },
        seed: document.manifest.seed,
        datasetRevision: document.manifest.datasetRevision,
        renderManifest: document.manifest,
        createdAt: savedProject?.createdAt ?? now,
        updatedAt: now,
      };

      await new DexieRenderProjectRepository().save(project);
      setSavedProject(project);
      setSuccess("Render project and manifest saved to this device.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save this render project locally.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async (format: ExportFormat) => {
    if (!document || previewIsStale || exporting) {
      setError("Create a current preview before exporting.");
      return;
    }

    if (document.coverage.fallbackGlyphCount > 0) {
      const confirmed = window.confirm(
        document.coverage.fallbackGlyphCount +
          " glyphs will use the reference-font fallback. Continue exporting?",
      );
      if (!confirmed) return;
    }

    setExporting(format);
    setError("");
    setSuccess("");
    try {
      const filename = sanitizeFileName(title);
      if (format === "pdf") {
        await exportStudioPdf(document, filename + ".pdf");
      } else if (currentPage) {
        const svg = createPageSvg(document, currentPage);
        if (format === "svg") {
          downloadBlob(
            createSvgBlob(svg),
            filename + "-page-" + String(pageIndex + 1).padStart(2, "0") + ".svg",
          );
        } else {
          const blob = await createPngBlob(
            svg,
            currentPage.widthPx,
            currentPage.heightPx,
          );
          downloadBlob(
            blob,
            filename + "-page-" + String(pageIndex + 1).padStart(2, "0") + ".png",
          );
        }
      }
      setSuccess(
        format === "pdf"
          ? "PDF generated locally."
          : format.toUpperCase() + " page generated locally.",
      );
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : "The export could not be completed by this browser.",
      );
    } finally {
      setExporting(null);
    }
  };

  const paperDimensions = getPaperDimensions(settings);

  return (
    <section className="page-stack studio-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">LOCAL DOCUMENT WORKSPACE</p>
          <h1>Handwriting Studio</h1>
          <p className="page-description">
            Arrange text on paper, preview randomized handwriting and export vector or document files on this device.
          </p>
        </div>
        <Badge tone={loading ? "warning" : initializationError ? "danger" : "success"}>
          {loading ? "Initializing" : initializationError ? "Unavailable" : "Local only"}
        </Badge>
      </div>

      {loading && <LoadingState label="Loading the Thai shaping engine and saved Studio project…" />}
      {initializationError && (
        <ErrorState description={initializationError} title="Studio could not start" />
      )}

      {!loading && !initializationError && (
        <div className="studio-workspace">
          <aside className="surface-card studio-controls">
            <div className="studio-panel-heading">
              <div>
                <p className="eyebrow">DOCUMENT</p>
                <h2>Text and layout</h2>
              </div>
              <Badge tone="neutral">IndexedDB</Badge>
            </div>

            <label className="library-field">
              <span>Project title</span>
              <input
                className="library-control"
                maxLength={80}
                onChange={(event) => setTitle(event.target.value)}
                value={title}
              />
            </label>

            <label className="library-field">
              <span>Text to render</span>
              <textarea
                className="library-control studio-text-input"
                maxLength={8000}
                onChange={(event) => setText(event.target.value)}
                placeholder="พิมพ์หรือวางข้อความภาษาไทย ภาษาอังกฤษ ตัวเลข และสัญลักษณ์ที่นี่…"
                value={text}
              />
              <small className="studio-helper">{text.length.toLocaleString()} / 8,000 characters</small>
            </label>

            <div className="studio-control-section">
              <h3>Handwriting style</h3>
              <label className="library-field">
                <span>Mode</span>
                <select
                  className="library-control"
                  onChange={(event) =>
                    setSettings((current) => ({
                      ...current,
                      mode: event.target.value as StudioSettings["mode"],
                    }))
                  }
                  value={settings.mode}
                >
                  {Object.entries(MODE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="library-field">
                <span>Variation amount · {settings.variationAmount}%</span>
                <input
                  className="studio-range"
                  max="100"
                  min="0"
                  onChange={(event) => updateNumber("variationAmount", event.target.value)}
                  type="range"
                  value={settings.variationAmount}
                />
              </label>
              <div className="studio-seed-row">
                <label className="library-field">
                  <span>Seed mode</span>
                  <select
                    className="library-control"
                    onChange={(event) => setSeedMode(event.target.value as SeedMode)}
                    value={seedMode}
                  >
                    <option value="auto">Auto</option>
                    <option value="fixed">Fixed</option>
                  </select>
                </label>
                <label className="library-field">
                  <span>Fixed seed</span>
                  <input
                    className="library-control"
                    disabled={seedMode !== "fixed"}
                    max="4294967295"
                    min="0"
                    onChange={(event) => updateNumber("seed", event.target.value)}
                    type="number"
                    value={settings.seed}
                  />
                </label>
              </div>
            </div>

            <div className="studio-control-section">
              <h3>Typography</h3>
              <div className="studio-two-column">
                <label className="library-field">
                  <span>Font size · px</span>
                  <input className="library-control" max="96" min="8" onChange={(event) => updateNumber("fontSizePx", event.target.value)} type="number" value={settings.fontSizePx} />
                </label>
                <label className="library-field">
                  <span>Line height</span>
                  <input className="library-control" max="3" min="1" onChange={(event) => updateNumber("lineHeight", event.target.value)} step="0.1" type="number" value={settings.lineHeight} />
                </label>
                <label className="library-field">
                  <span>Letter spacing · px</span>
                  <input className="library-control" max="12" min="-2" onChange={(event) => updateNumber("letterSpacingPx", event.target.value)} step="0.1" type="number" value={settings.letterSpacingPx} />
                </label>
              </div>
            </div>

            <div className="studio-control-section">
              <h3>Paper</h3>
              <label className="library-field">
                <span>Paper size</span>
                <select
                  className="library-control"
                  onChange={(event) => setSettings((current) => ({ ...current, paperSize: event.target.value as StudioPaperSize }))}
                  value={settings.paperSize}
                >
                  <option value="auto">Auto · continuous page</option>
                  <option value="a4">A4</option>
                  <option value="letter">US Letter</option>
                  <option value="custom">Custom</option>
                </select>
              </label>
              {settings.paperSize === "custom" && (
                <div className="studio-two-column">
                  <label className="library-field">
                    <span>Width · mm</span>
                    <input className="library-control" max="500" min="80" onChange={(event) => updateNumber("customWidthMm", event.target.value)} type="number" value={settings.customWidthMm} />
                  </label>
                  <label className="library-field">
                    <span>Height · mm</span>
                    <input className="library-control" max="700" min="80" onChange={(event) => updateNumber("customHeightMm", event.target.value)} type="number" value={settings.customHeightMm} />
                  </label>
                </div>
              )}
              <div className="studio-two-column">
                <label className="library-field">
                  <span>Top margin · mm</span>
                  <input className="library-control" max="80" min="0" onChange={(event) => updateNumber("marginTopMm", event.target.value)} type="number" value={settings.marginTopMm} />
                </label>
                <label className="library-field">
                  <span>Right margin · mm</span>
                  <input className="library-control" max="80" min="0" onChange={(event) => updateNumber("marginRightMm", event.target.value)} type="number" value={settings.marginRightMm} />
                </label>
                <label className="library-field">
                  <span>Bottom margin · mm</span>
                  <input className="library-control" max="80" min="0" onChange={(event) => updateNumber("marginBottomMm", event.target.value)} type="number" value={settings.marginBottomMm} />
                </label>
                <label className="library-field">
                  <span>Left margin · mm</span>
                  <input className="library-control" max="80" min="0" onChange={(event) => updateNumber("marginLeftMm", event.target.value)} type="number" value={settings.marginLeftMm} />
                </label>
              </div>
            </div>

            <Button className="studio-render-button" disabled={rendering || !text.trim()} onClick={() => void handleRender()} size="md" variant="primary">
              <RefreshCw aria-hidden="true" size={15} />
              {rendering ? "Rendering…" : "Regenerate preview"}
            </Button>
            {rendering && <p className="studio-progress" role="status">{renderStage}</p>}
          </aside>

          <div className="studio-output-column">
            <section className="surface-card studio-preview-panel">
              <div className="studio-panel-heading">
                <div>
                  <p className="eyebrow">PAPER PREVIEW</p>
                  <h2>Page layout</h2>
                  <p className="studio-helper">
                    {paperDimensions.widthMm.toFixed(1)} × {(document && settings.paperSize === "auto" ? document.heightPx / (96 / 25.4) : paperDimensions.heightMm).toFixed(1)} mm · {document ? document.pages.length : "—"} page(s)
                  </p>
                </div>
                {document && (
                  <div className="studio-page-controls">
                    <Button disabled={pageIndex <= 0} onClick={() => setPageIndex((current) => Math.max(0, current - 1))} size="sm" variant="secondary">
                      <ArrowLeft aria-hidden="true" size={14} />
                    </Button>
                    <span>{pageIndex + 1} / {document.pages.length}</span>
                    <Button disabled={pageIndex >= document.pages.length - 1} onClick={() => setPageIndex((current) => Math.min(document.pages.length - 1, current + 1))} size="sm" variant="secondary">
                      <ArrowRight aria-hidden="true" size={14} />
                    </Button>
                  </div>
                )}
              </div>

              <div className="studio-zoom-controls">
                <span>Zoom</span>
                <input aria-label="Preview zoom" max="100" min="25" onChange={(event) => setZoom(Number(event.target.value) / 100)} type="range" value={Math.round(zoom * 100)} />
                <strong>{Math.round(zoom * 100)}%</strong>
              </div>

              <div className="studio-paper-viewport">
                {document && currentPage ? (
                  <StudioPaperPreview document={document} pageIndex={pageIndex} zoom={zoom} />
                ) : (
                  <div className="studio-empty-preview">
                    <FileText aria-hidden="true" size={26} />
                    <strong>Your paper preview will appear here</strong>
                    <span>Enter text, adjust the page and regenerate the preview.</span>
                  </div>
                )}
              </div>
              {document && previewIsStale && (
                <p className="studio-stale-note" role="status">Settings or text have changed. Regenerate the preview before saving or exporting.</p>
              )}
            </section>

            {document && (
              <section className="surface-card studio-export-panel">
                <div className="studio-panel-heading">
                  <div>
                    <p className="eyebrow">OUTPUT AND COVERAGE</p>
                    <h2>Render report</h2>
                  </div>
                  <Badge tone={document.coverage.fallbackGlyphCount > 0 ? "warning" : "success"}>
                    {document.coverage.fallbackGlyphCount > 0 ? "Fallback present" : "No fallback"}
                  </Badge>
                </div>

                <div className="studio-report-grid">
                  <div><span>Glyphs</span><strong>{document.coverage.glyphCount}</strong></div>
                  <div><span>Handwriting samples</span><strong>{document.coverage.handwritingGlyphCount}</strong></div>
                  <div><span>Reference fallback</span><strong>{document.coverage.fallbackGlyphCount}</strong></div>
                  <div><span>Dataset revision</span><strong>{document.manifest.datasetRevision}</strong></div>
                </div>

                {document.coverage.fallbackGlyphCount > 0 && (
                  <div className="studio-fallback-warning" role="status">
                    <AlertTriangle aria-hidden="true" size={17} />
                    <span>
                      {document.coverage.fallbackGlyphCount} glyph(s) will use reference-font outlines. Export asks for confirmation before continuing.
                    </span>
                  </div>
                )}

                <div className="studio-manifest">
                  <span>Mode: {MODE_LABELS[document.settings.mode]}</span>
                  <span>Seed: {document.manifest.seed}</span>
                  <span>Selected samples: {document.manifest.sampleIds.length}</span>
                </div>

                <div className="studio-export-actions">
                  <Button disabled={previewIsStale || exporting !== null} onClick={() => void handleExport("png")} size="sm" variant="secondary">
                    <FileImage aria-hidden="true" size={14} />
                    {exporting === "png" ? "Creating PNG…" : "PNG page"}
                  </Button>
                  <Button disabled={previewIsStale || exporting !== null} onClick={() => void handleExport("svg")} size="sm" variant="secondary">
                    <Download aria-hidden="true" size={14} />
                    {exporting === "svg" ? "Creating SVG…" : "SVG page"}
                  </Button>
                  <Button disabled={previewIsStale || exporting !== null} onClick={() => void handleExport("pdf")} size="sm" variant="secondary">
                    <FileText aria-hidden="true" size={14} />
                    {exporting === "pdf" ? "Creating PDF…" : "PDF document"}
                  </Button>
                </div>
                <p className="studio-helper">PNG and SVG export the selected page. PDF exports all pages. Files are generated in this browser; no text or dataset is uploaded.</p>
              </section>
            )}

            <section className="surface-card studio-save-panel">
              <div className="studio-save-info">
                <strong>{savedProject ? "Saved local project" : "Unsaved project"}</strong>
                <span>{savedProject ? "Last saved " + new Date(savedProject.updatedAt).toLocaleString() : "Save the source text, render settings and manifest in this browser."}</span>
              </div>
              <Button disabled={!document || previewIsStale || saving} onClick={() => void handleSaveProject()} size="sm" variant="primary">
                <Save aria-hidden="true" size={14} />
                {saving ? "Saving…" : "Save project"}
              </Button>
            </section>

            {rendering && <LoadingState label={renderStage || "Rendering document…"} />}
            {error && <ErrorState description={error} title="Studio action failed" />}
            {success && <p className="studio-success" role="status">{success}</p>}
          </div>
        </div>
      )}
    </section>
  );
}
