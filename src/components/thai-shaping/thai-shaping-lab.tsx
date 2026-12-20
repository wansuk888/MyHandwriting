"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/ui/states";
import type { GlyphCatalog } from "@/modules/glyphs/glyph-types";
import {
  createThaiShaper,
  positionShapedGlyphs,
  mapNormalizedSamplePointToFontUnits,
  sampleStrokeWidthInFontUnits,
  THAI_SAMPLE_RENDERER_TEXT,
  THAI_TEST_CORPUS,
  type HandwritingSampleAsset,
  type PositionedSampleGlyph,
  type ThaiShapingResult,
  type ThaiShaper,
} from "@/modules/text";
import { localDatabase } from "@/modules/storage/db";

const FONT_URL = "/fonts/NotoSansThai_400Regular.ttf";
const PREVIEW_SCALE = 0.12;
const PREVIEW_BASELINE = 132;
const PREVIEW_LEFT = 18;

interface CorpusResult {
  text: string;
  glyphCount: number;
  clusterMapValid: boolean;
  totalAdvanceX: number;
  graphemeCount: number;
}

function buildSamplePath(
  placement: PositionedSampleGlyph,
): Array<{ path: string; color: string; width: number }> {
  const { glyph, sample } = placement;
  if (!sample || !glyph.extents) return [];

  const result: Array<{ path: string; color: string; width: number }> = [];
  for (const stroke of sample.payload.strokes) {
    const commands = stroke.points.map((point, index) => {
      const mapped = mapNormalizedSamplePointToFontUnits(
        point,
        sample.sample,
        glyph.extents!,
      );
      return (index === 0 ? "M " : "L ") + mapped.x + " " + mapped.y;
    });

    if (commands.length === 0) continue;
    result.push({
      path: commands.join(" "),
      color: stroke.color,
      width: sampleStrokeWidthInFontUnits(
        stroke.width,
        sample.payload,
        glyph.extents,
      ),
    });
  }
  return result;
}

function ShapedPreview({
  placements,
  result,
}: {
  placements: PositionedSampleGlyph[];
  result: ThaiShapingResult;
}) {
  const widthUnits = Math.max(
    1,
    result.glyphs.reduce((sum, glyph) => sum + glyph.xAdvance, 0),
  );
  const viewWidth = Math.max(250, widthUnits * PREVIEW_SCALE + PREVIEW_LEFT * 2);
  const handwritingCount = placements.filter(
    (placement) => placement.sample && placement.glyph.extents,
  ).length;

  return (
    <div className="thai-preview-wrap">
      <svg
        aria-label="Thai shaped glyph preview using reference font or local handwriting samples"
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
        {placements.map((placement, index) => {
          const { glyph } = placement;
          const x = PREVIEW_LEFT + placement.originX * PREVIEW_SCALE;
          const y = PREVIEW_BASELINE - placement.originY * PREVIEW_SCALE;
          const paths = buildSamplePath(placement);

          return (
            <g
              key={glyph.glyphId + "-" + glyph.cluster + "-" + index}
              transform={"translate(" + x + " " + y + ") scale(" + PREVIEW_SCALE + " " + -PREVIEW_SCALE + ")"}
            >
              {paths.length > 0 ? (
                paths.map((stroke, strokeIndex) => (
                  <path
                    d={stroke.path}
                    fill="none"
                    key={strokeIndex}
                    stroke={stroke.color}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={stroke.width}
                  />
                ))
              ) : (
                <path className="thai-reference-glyph" d={glyph.path} />
              )}
            </g>
          );
        })}
      </svg>
      <div className="thai-preview-caption">
        <span>{result.glyphs.length} shaped glyphs</span>
        <span>{handwritingCount} handwriting replacements</span>
        <span>{placements.length - handwritingCount} reference fallbacks</span>
      </div>
    </div>
  );
}

async function loadActiveSampleAssets(
  shapedGlyphs: ThaiShapingResult["glyphs"],
): Promise<Map<string, HandwritingSampleAsset>> {
  const sourceCharacters = Array.from(
    new Set(
      shapedGlyphs
        .map((glyph) => glyph.sourceCharacter)
        .filter((character): character is string => Boolean(character)),
    ),
  );
  if (sourceCharacters.length === 0) return new Map();

  const catalog = await localDatabase.glyphCatalog.toArray();
  const matchingGlyphs = catalog.filter((glyph) =>
    sourceCharacters.includes(glyph.character),
  );
  if (matchingGlyphs.length === 0) return new Map();

  const glyphById = new Map(matchingGlyphs.map((glyph) => [glyph.id, glyph]));
  const activeSamples = await localDatabase.glyphSamples
    .where("glyphId")
    .anyOf(matchingGlyphs.map((glyph) => glyph.id))
    .toArray();

  const eligible = activeSamples.filter(
    (sample) =>
      sample.status === "active" &&
      sample.deletedAt == null &&
      sample.randomWeight > 0,
  );

  const payloadRecords = await Promise.all(
    eligible.map(async (sample) => ({
      sample,
      glyph: glyphById.get(sample.glyphId),
      payload: await localDatabase.strokePayloads.get(sample.strokePayloadId),
    })),
  );

  const assets = new Map<string, HandwritingSampleAsset>();
  for (const record of payloadRecords) {
    if (
      !record.glyph ||
      !record.payload ||
      record.payload.strokes.length === 0 ||
      assets.has(record.glyph.character)
    ) {
      continue;
    }
    assets.set(record.glyph.character, {
      character: record.glyph.character,
      sample: record.sample,
      payload: record.payload,
    });
  }
  return assets;
}

export function ThaiShapingLab() {
  const [shaper, setShaper] = useState<ThaiShaper | null>(null);
  const [fontName, setFontName] = useState("Noto Sans Thai Regular");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [text, setText] = useState(THAI_SAMPLE_RENDERER_TEXT);
  const [result, setResult] = useState<ThaiShapingResult | null>(null);
  const [corpusResults, setCorpusResults] = useState<CorpusResult[]>([]);
  const [sampleAssets, setSampleAssets] = useState<Map<string, HandwritingSampleAsset>>(
    new Map(),
  );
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

        let assets = new Map<string, HandwritingSampleAsset>();
        let assetsError = "";
        try {
          assets = await loadActiveSampleAssets(initialResult.glyphs);
        } catch {
          assetsError = "Local handwriting samples could not be read. The reference-font preview is still available.";
        }

        if (cancelled) return;
        setShaper(engine);
        setFontName("Noto Sans Thai Regular · " + engine.upem + " UPEM");
        setCorpusResults(report);
        setResult(initialResult);
        setSampleAssets(assets);
        setSampleLoadError(assetsError);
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

  const placements = useMemo(
    () => (result ? positionShapedGlyphs(result.glyphs, sampleAssets) : []),
    [result, sampleAssets],
  );

  const handleShape = async () => {
    if (!shaper) return;
    const next = shaper.shape(text);
    setResult(next);
    setSampleAssets(new Map());
    try {
      setSampleAssets(await loadActiveSampleAssets(next.glyphs));
      setSampleLoadError("");
    } catch {
      setSampleLoadError("Local handwriting samples could not be read. The reference-font preview is still available.");
    }
  };

  return (
    <section className="page-stack thai-lab-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">TECHNICAL SPIKE · UNICODE 17</p>
          <h1>Thai Shaping Lab</h1>
          <p className="page-description">
            Inspect Unicode clusters and HarfBuzz glyph positioning before building the full renderer.
          </p>
        </div>
        <Badge tone={loading ? "warning" : error ? "danger" : "success"}>
          {loading ? "Initializing" : error ? "Unavailable" : "WASM ready"}
        </Badge>
      </div>

      {loading && <LoadingState label="Loading local reference font and shaping the Thai corpus…" />}
      {error && (
        <ErrorState description={error} title="Thai shaping initialization failed" />
      )}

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
              <span>Font source</span>
              <strong>Local TTF · SIL OFL 1.1</strong>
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
              <Button disabled={!text.trim()} onClick={handleShape} size="sm" variant="primary">
                Shape text
              </Button>
            </div>
          </section>

          {result && (
            <section className="surface-card thai-lab-result-panel">
              <div className="thai-lab-section-heading">
                <div>
                  <p className="eyebrow">POSITIONED GLYPH RUN</p>
                  <h2>Sample renderer prototype</h2>
                  <p>
                    Glyph paths are positioned from HarfBuzz advances and offsets. Local Active samples replace only the matching source glyph; other glyphs remain reference fallbacks.
                  </p>
                </div>
                <Badge tone={result.clusterMapValid ? "success" : "danger"}>
                  {result.clusterMapValid ? "Cluster map valid" : "Cluster map needs review"}
                </Badge>
              </div>

              <ShapedPreview placements={placements} result={result} />

              <div className="thai-lab-result-stats">
                <div><span>Input graphemes</span><strong>{result.graphemes.length}</strong></div>
                <div><span>Output glyphs</span><strong>{result.glyphs.length}</strong></div>
                <div><span>Advance X</span><strong>{result.totalAdvanceX}</strong></div>
                <div><span>Source spans covered</span><strong>{result.sourceCoverageComplete ? "Yes" : "Partial"}</strong></div>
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
                    </tr>
                  </thead>
                  <tbody>
                    {placements.map((placement, index) => (
                      <tr key={placement.glyph.glyphId + "-" + index}>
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="thai-lab-footnote">
                Cluster values are UTF-16 source offsets. GID is HarfBuzz&apos;s output glyph index, not a Unicode code point. Mark positions are not randomized.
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
            <p className="eyebrow">READING THE RESULT</p>
            <ul>
              <li>Clusters identify source-text spans. They are not the same thing as final glyph IDs or a universal one-character/one-glyph mapping.</li>
              <li>Advances move the pen position; offsets position each glyph relative to that pen position.</li>
              <li>For Thai marks, HarfBuzz supplies the placement. A handwriting sample is substituted inside that positioned glyph box; the original shaping advance and offset remain unchanged.</li>
              <li>Only samples already saved as Active in this browser are eligible. No example samples are generated for this lab.</li>
            </ul>
          </section>
        </>
      )}
    </section>
  );
}
