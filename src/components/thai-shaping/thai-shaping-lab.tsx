"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/ui/states";
import {
  THAI_SAMPLE_RENDERER_TEXT,
  THAI_TEST_CORPUS,
  createThaiShaper,
  type ThaiShapingResult,
  type ThaiShaper,
} from "@/modules/text";
import {
  loadRendererDataset,
  renderShapedText,
  type RendererConfig,
  type RendererDataset,
  type RendererMode,
  type RendererOutput,
} from "@/modules/renderer";

const FONT_URL = "/fonts/NotoSansThai_400Regular.ttf";
const PREVIEW_SCALE = 0.12;
const PREVIEW_BASELINE = 132;
const PREVIEW_LEFT = 18;
const DEFAULT_SEED = 20261220;

interface CorpusResult {
  text: string;
  glyphCount: number;
  clusterMapValid: boolean;
  totalAdvanceX: number;
  graphemeCount: number;
}

function strokePath(points: Array<{ x: number; y: number }>): string {
  return points
    .map((point, index) =>
      (index === 0 ? "M " : "L ") + point.x + " " + point.y,
    )
    .join(" ");
}

function ShapedPreview({
  result,
  rendered,
}: {
  result: ThaiShapingResult;
  rendered: RendererOutput;
}) {
  const widthUnits = Math.max(
    1,
    result.glyphs.reduce((sum, glyph) => sum + glyph.xAdvance, 0),
  );
  const viewWidth = Math.max(250, widthUnits * PREVIEW_SCALE + PREVIEW_LEFT * 2);

  return (
    <div className="thai-preview-wrap">
      <svg
        aria-label="Thai handwriting render with reference-font fallback"
        className="thai-preview-svg"
        role="img"
        viewBox={"0 0 " + viewWidth + " 180"}
      >
        <line
          x1="0"
          x2={viewWidth}
          y1={PREVIEW_BASELINE}
          y2={PREVIEW_BASELINE}
          className="thai-preview-baseline"
        />
        {rendered.glyphs.map((placement, index) => {
          const { glyph } = placement;
          const x = PREVIEW_LEFT + placement.originX * PREVIEW_SCALE;
          const y = PREVIEW_BASELINE - placement.originY * PREVIEW_SCALE;

          return (
            <g
              key={glyph.glyphId + "-" + glyph.cluster + "-" + index}
              transform={"translate(" + x + " " + y + ") scale(" + PREVIEW_SCALE + " " + -PREVIEW_SCALE + ")"}
            >
              {placement.sample && placement.strokes.length > 0 ? (
                placement.strokes.map((stroke, strokeIndex) => (
                  <g key={strokeIndex}>
                    {stroke.points.length > 1 ? (
                      <path
                        d={strokePath(stroke.points)}
                        fill="none"
                        stroke={stroke.color}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={stroke.width}
                      />
                    ) : stroke.points.length === 1 ? (
                      <circle
                        cx={stroke.points[0].x}
                        cy={stroke.points[0].y}
                        fill={stroke.color}
                        r={Math.max(0.5, stroke.width / 2)}
                      />
                    ) : null}
                  </g>
                ))
              ) : (
                <path className="thai-reference-glyph" d={glyph.path} />
              )}
            </g>
          );
        })}
      </svg>
      <div className="thai-preview-caption">
        <span>{rendered.coverage.glyphCount} shaped glyphs</span>
        <span>{rendered.coverage.handwritingGlyphCount} handwriting replacements</span>
        <span>{rendered.coverage.fallbackGlyphCount} reference fallbacks</span>
      </div>
    </div>
  );
}

const MODE_LABELS: Record<RendererMode, string> = {
  natural: "Natural",
  realistic: "Realistic",
  clean: "Clean",
  random: "Random",
  consistent: "Consistent",
};

function formatFallbackReason(reason: string | null): string {
  switch (reason) {
    case "unmapped-source":
      return "Source mapping is ambiguous";
    case "no-sample":
      return "No saved sample";
    case "no-eligible-sample":
      return "No Active sample with valid stroke data";
    case "missing-reference-extents":
      return "Reference glyph extents unavailable";
    default:
      return "—";
  }
}

export function ThaiShapingLab() {
  const [shaper, setShaper] = useState<ThaiShaper | null>(null);
  const [fontName, setFontName] = useState("Noto Sans Thai Regular");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [text, setText] = useState(THAI_SAMPLE_RENDERER_TEXT);
  const [result, setResult] = useState<ThaiShapingResult | null>(null);
  const [corpusResults, setCorpusResults] = useState<CorpusResult[]>([]);
  const [dataset, setDataset] = useState<RendererDataset>({ revision: 0, samples: [] });
  const [rendered, setRendered] = useState<RendererOutput | null>(null);
  const [rendererMode, setRendererMode] = useState<RendererMode>("natural");
  const [renderedMode, setRenderedMode] = useState<RendererMode>("natural");
  const [seedInput, setSeedInput] = useState(String(DEFAULT_SEED));
  const [seedError, setSeedError] = useState("");
  const [sampleLoadError, setSampleLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;

    const initialize = async () => {
      try {
        const response = await fetch(FONT_URL);
        if (!response.ok) {
          throw new Error("The local Noto Sans Thai reference font could not be loaded.");
        }

        const fontData = await response.arrayBuffer();
        const engine = await createThaiShaper(fontData);
        const report = THAI_TEST_CORPUS.map((corpusText) => {
          const shaped = engine.shape(corpusText);
          return {
            text: corpusText,
            glyphCount: shaped.glyphs.length,
            clusterMapValid: shaped.clusterMapValid,
            totalAdvanceX: shaped.totalAdvanceX,
            graphemeCount: shaped.graphemes.length,
          };
        });
        const initialResult = engine.shape(THAI_SAMPLE_RENDERER_TEXT);

        let initialDataset: RendererDataset = { revision: 0, samples: [] };
        let loadError = "";
        try {
          initialDataset = await loadRendererDataset();
        } catch {
          loadError = "Local handwriting data could not be read. The reference-font fallback remains available.";
        }

        const initialConfig: RendererConfig = {
          mode: "natural",
          seed: DEFAULT_SEED,
        };
        const initialRender = renderShapedText(initialResult, initialDataset, initialConfig);

        if (cancelled) return;
        setShaper(engine);
        setFontName("Noto Sans Thai Regular · " + engine.upem + " UPEM");
        setCorpusResults(report);
        setDataset(initialDataset);
        setResult(initialResult);
        setRendered(initialRender);
        setRenderedMode("natural");
        setSampleLoadError(loadError);
        setLoading(false);
      } catch (loadError) {
        if (cancelled) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not initialize the Thai shaping engine.",
        );
        setLoading(false);
      }
    };

    void initialize();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleShape = async () => {
    if (!shaper) return;

    const nextSeed = Number(seedInput);
    if (!Number.isSafeInteger(nextSeed) || nextSeed < 0 || nextSeed > 0xffffffff) {
      setSeedError("Seed must be an integer from 0 to 4,294,967,295.");
      return;
    }

    setSeedError("");
    const nextResult = shaper.shape(text);
    let nextDataset = dataset;
    try {
      nextDataset = await loadRendererDataset();
      setSampleLoadError("");
    } catch {
      setSampleLoadError("The latest local dataset could not be read. The previously loaded dataset is still in use.");
    }

    try {
      const nextConfig: RendererConfig = { mode: rendererMode, seed: nextSeed };
      const nextRender = renderShapedText(nextResult, nextDataset, nextConfig);
      setDataset(nextDataset);
      setResult(nextResult);
      setRendered(nextRender);
      setRenderedMode(rendererMode);
      setError("");
    } catch (renderError) {
      setError(
        renderError instanceof Error
          ? renderError.message
          : "The handwriting renderer could not render this text.",
      );
    }
  };

  return (
    <section className="page-stack thai-lab-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">UNICODE SHAPING · EXPERIMENTAL RENDERER</p>
          <h1>Thai Shaping Lab</h1>
          <p className="page-description">
            Shape original Thai text, render saved handwriting variants and inspect fallback coverage.
          </p>
        </div>
        <Badge tone={loading ? "warning" : error ? "danger" : "success"}>
          {loading ? "Initializing" : error ? "Unavailable" : "WASM ready"}
        </Badge>
      </div>

      {loading && <LoadingState label="Loading local reference font, shaping engine and handwriting dataset…" />}
      {error && <ErrorState description={error} title="Thai renderer initialization failed" />}

      {!loading && !error && shaper && (
        <>
          <section className="surface-card thai-lab-summary">
            <div>
              <span>Shaping engine</span>
              <strong>HarfBuzz WASM · harfbuzzjs 1.6.4</strong>
            </div>
            <div>
              <span>Reference font</span>
              <strong>{fontName}</strong>
            </div>
            <div>
              <span>Segmentation</span>
              <strong>Intl.Segmenter + UAX #29 fallback</strong>
            </div>
            <div>
              <span>Local dataset</span>
              <strong>Revision {dataset.revision} · {dataset.samples.length} stored variants</strong>
            </div>
          </section>

          <section className="surface-card thai-lab-editor">
            <div className="thai-lab-section-heading">
              <div>
                <p className="eyebrow">LIVE SHAPING</p>
                <h2>Shape Thai text</h2>
                <p>Original input is shaped as entered. NFC is retained separately as a lookup key.</p>
              </div>
            </div>
            <label className="library-field">
              <span>Original text</span>
              <textarea
                className="library-control thai-lab-textarea"
                onChange={(event) => setText(event.target.value)}
                value={text}
              />
            </label>
            <div className="thai-lab-editor-footer">
              <span>
                NFC lookup: <strong>{text.normalize("NFC") || "—"}</strong>
              </span>
            </div>

            <div className="thai-lab-render-controls">
              <label className="library-field">
                <span>Renderer mode</span>
                <select
                  className="library-control"
                  onChange={(event) => setRendererMode(event.target.value as RendererMode)}
                  value={rendererMode}
                >
                  {Object.entries(MODE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="library-field">
                <span>Seed (unsigned 32-bit integer)</span>
                <input
                  className="library-control"
                  max="4294967295"
                  min="0"
                  onChange={(event) => setSeedInput(event.target.value)}
                  step="1"
                  type="number"
                  value={seedInput}
                />
              </label>
            </div>
            {seedError && <p className="thai-lab-warning" role="alert">{seedError}</p>}
            <div className="thai-lab-editor-footer">
              <span>Same seed + same dataset revision + same mode produces the same render.</span>
              <Button disabled={!text.trim()} onClick={() => void handleShape()} size="sm" variant="primary">
                Shape and render
              </Button>
            </div>
          </section>

          {result && rendered && (
            <section className="surface-card thai-lab-result-panel">
              <div className="thai-lab-section-heading">
                <div>
                  <p className="eyebrow">RENDERED GLYPH RUN</p>
                  <h2>Randomized handwriting preview</h2>
                  <p>
                    HarfBuzz advances and offsets remain authoritative. Variation is bounded and Thai marks receive tighter limits; unsupported source mappings use the reference font.
                  </p>
                </div>
                <Badge tone={result.clusterMapValid ? "success" : "warning"}>
                  {result.clusterMapValid ? "Cluster map valid" : "Cluster map needs review"}
                </Badge>
              </div>

              <ShapedPreview result={result} rendered={rendered} />

              <div className="thai-lab-result-stats">
                <div><span>Input graphemes</span><strong>{result.graphemes.length}</strong></div>
                <div><span>Output glyphs</span><strong>{rendered.coverage.glyphCount}</strong></div>
                <div><span>Handwriting</span><strong>{rendered.coverage.handwritingGlyphCount}</strong></div>
                <div><span>Reference fallback</span><strong>{rendered.coverage.fallbackGlyphCount}</strong></div>
              </div>

              <div className="thai-lab-manifest">
                <div><span>Mode</span><strong>{MODE_LABELS[renderedMode]}</strong></div>
                <div><span>Seed</span><strong>{rendered.manifest.seed}</strong></div>
                <div><span>Dataset revision</span><strong>{rendered.manifest.datasetRevision}</strong></div>
                <div><span>Unique selected samples</span><strong>{rendered.manifest.sampleIds.length}</strong></div>
                <details>
                  <summary>Render manifest · selected sample IDs</summary>
                  <code>{rendered.manifest.sampleIds.length > 0 ? rendered.manifest.sampleIds.join("\n") : "No handwriting samples selected."}</code>
                </details>
              </div>

              {sampleLoadError && <p className="thai-lab-warning">{sampleLoadError}</p>}
              <div className="thai-lab-glyph-table-wrap">
                <table className="thai-lab-glyph-table">
                  <thead>
                    <tr>
                      <th>Index</th>
                      <th>GID</th>
                      <th>Cluster</th>
                      <th>Source</th>
                      <th>GDEF</th>
                      <th>Advance (x, y)</th>
                      <th>Offset (x, y)</th>
                      <th>Replacement</th>
                      <th>Fallback reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rendered.glyphs.map((placement, index) => (
                      <tr key={placement.glyph.glyphId + "-" + placement.glyph.cluster + "-" + index}>
                        <td>{index}</td>
                        <td>{placement.glyph.glyphId}</td>
                        <td>{placement.glyph.cluster}</td>
                        <td>{placement.glyph.sourceCharacter ?? placement.glyph.sourceText}</td>
                        <td>{placement.glyph.glyphClass}</td>
                        <td>{placement.glyph.xAdvance}, {placement.glyph.yAdvance}</td>
                        <td>{placement.glyph.xOffset}, {placement.glyph.yOffset}</td>
                        <td>
                          <Badge tone={placement.sample ? "success" : "neutral"}>
                            {placement.sample ? "Handwriting" : "Reference"}
                          </Badge>
                        </td>
                        <td>{formatFallbackReason(placement.fallbackReason)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="thai-lab-footnote">
                Cluster values are UTF-16 source offsets. GID is HarfBuzz&apos;s output glyph index, not a Unicode code point. Random variation changes sample geometry and inter-cluster placement only; it does not overwrite shaping advances or offsets.
              </p>
            </section>
          )}

          <section className="surface-card thai-lab-corpus-panel">
            <div className="thai-lab-section-heading">
              <div>
                <p className="eyebrow">TEST CORPUS</p>
                <h2>Thai shaping coverage</h2>
                <p>{corpusResults.length} words shaped with the same local font and WASM engine.</p>
              </div>
              <Badge tone={corpusResults.every((entry) => entry.clusterMapValid && entry.glyphCount > 0) ? "success" : "warning"}>
                {corpusResults.filter((entry) => entry.clusterMapValid).length}/{corpusResults.length} mapped
              </Badge>
            </div>
            <div className="thai-lab-corpus-grid">
              {corpusResults.map((entry) => (
                <div className="thai-lab-corpus-item" key={entry.text}>
                  <strong>{entry.text}</strong>
                  <span>{entry.graphemeCount} clusters · {entry.glyphCount} glyphs</span>
                  <Badge tone={entry.clusterMapValid ? "success" : "danger"}>
                    {entry.clusterMapValid ? "Mapped" : "Review"}
                  </Badge>
                </div>
              ))}
            </div>
          </section>

          <section className="surface-card thai-lab-notes">
            <p className="eyebrow">RENDERER RULES</p>
            <ul>
              <li>Only real local samples marked Active, not soft-deleted, with positive random weight and valid stroke data are eligible.</li>
              <li>Natural, Realistic, Clean, Random and Consistent use bounded mode-specific variation. Thai marks have narrower scale and rotation limits than base glyphs.</li>
              <li>Sample baseline and explicit baseline/top/bottom/attachment anchors control the local sample pivot. HarfBuzz mark offsets remain unchanged; anchors do not replace GPOS shaping data.</li>
              <li>When no unambiguous source mapping or eligible sample exists, the reference font remains visible and the reason appears in coverage.</li>
              <li>Rendering creates new geometry in memory. It never edits raw stroke samples or writes generated output back to IndexedDB.</li>
            </ul>
          </section>
        </>
      )}
    </section>
  );
}
