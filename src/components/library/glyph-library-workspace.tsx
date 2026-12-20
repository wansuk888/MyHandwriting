"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CircleHelp,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import type {
  AnchorPoint,
  CompositionSample,
  GlyphCatalog,
  GlyphCategory,
  GlyphSample,
  GlyphSampleStatus,
  GlyphScript,
  StrokePayload,
} from "@/modules/glyphs/glyph-types";
import {
  DEFAULT_ADEQUATE_SAMPLE_THRESHOLD,
  buildGlyphLibraryRows,
  filterGlyphLibraryRows,
  isRandomPoolEligible,
  summarizeCompositionCoverage,
  summarizeGlyphCoverage,
  type CoverageFilter,
  type CoverageLevel,
  type GlyphLibraryFilters,
  type GlyphLibraryRow,
} from "@/modules/glyphs/glyph-library";
import { localDatabase } from "@/modules/storage/db";
import {
  DexieGlyphSampleRepository,
  type GlyphSampleUpdate,
} from "@/modules/storage/repositories";

const PAGE_SIZE = 48;

const SCRIPT_LABELS: Record<GlyphScript, string> = {
  thai: "Thai",
  latin: "Latin",
  common: "Common",
};

const CATEGORY_LABELS: Record<GlyphCategory, string> = {
  consonant: "Consonant",
  vowel: "Vowel",
  tone: "Tone mark",
  digit: "Digit",
  punctuation: "Punctuation",
  symbol: "Symbol",
};

const STATUS_LABELS: Record<GlyphSampleStatus, string> = {
  draft: "Draft",
  active: "Active",
  review: "Review",
  inactive: "Inactive",
  deleted: "Deleted",
};

const COVERAGE_LABELS: Record<CoverageLevel, string> = {
  missing: "Missing",
  low: "Low",
  adequate: "Adequate",
};

function coverageTone(level: CoverageLevel): "neutral" | "success" | "warning" {
  if (level === "adequate") return "success";
  if (level === "low") return "warning";
  return "neutral";
}

function SampleStrokePreview({ payload }: { payload: StrokePayload | undefined }) {
  if (!payload || payload.strokes.length === 0) {
    return <div className="library-preview-empty">No stroke data</div>;
  }

  const width = Math.max(1, payload.canvasWidth);
  const height = Math.max(1, payload.canvasHeight);

  return (
    <svg
      aria-label="Stored handwriting sample preview"
      className="library-stroke-preview"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      viewBox={"0 0 " + width + " " + height}
    >
      {payload.strokes.map((stroke, index) => {
        const path = stroke.points
          .map((point, pointIndex) => {
            const command = pointIndex === 0 ? "M" : "L";
            return command + " " + point.x * width + " " + point.y * height;
          })
          .join(" ");

        return (
          <g key={index}>
            {stroke.points.length > 1 ? (
              <path
                d={path}
                fill="none"
                stroke={stroke.color}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={stroke.width}
              />
            ) : stroke.points.length === 1 ? (
              <circle
                cx={stroke.points[0].x * width}
                cy={stroke.points[0].y * height}
                fill={stroke.color}
                r={Math.max(1, stroke.width / 2)}
              />
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function parseAnchors(value: string): Record<string, AnchorPoint> {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Anchors must be a JSON object.");
  }

  const entries = Object.entries(parsed as Record<string, unknown>);
  const anchors: Record<string, AnchorPoint> = {};

  for (const [name, candidate] of entries) {
    if (
      !name.trim() ||
      !candidate ||
      typeof candidate !== "object" ||
      Array.isArray(candidate)
    ) {
      throw new Error("Each anchor needs a name and x/y coordinates.");
    }

    const point = candidate as Record<string, unknown>;
    if (
      typeof point.x !== "number" ||
      typeof point.y !== "number" ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      point.x < 0 ||
      point.x > 1 ||
      point.y < 0 ||
      point.y > 1
    ) {
      throw new Error("Anchor coordinates must be numbers between 0 and 1.");
    }

    anchors[name] = { x: point.x, y: point.y };
  }

  return anchors;
}

type SampleEditorProps = {
  sample: GlyphSample;
  payload: StrokePayload | undefined;
  onSave: (id: string, changes: GlyphSampleUpdate) => Promise<void>;
  onDelete: (sample: GlyphSample) => Promise<void>;
};

function SampleEditor({ onDelete, onSave, payload, sample }: SampleEditorProps) {
  const [status, setStatus] = useState<Exclude<GlyphSampleStatus, "deleted">>(
    sample.status === "deleted" ? "inactive" : sample.status,
  );
  const [randomWeight, setRandomWeight] = useState(String(sample.randomWeight));
  const [baseline, setBaseline] = useState(String(sample.baseline));
  const [advanceWidth, setAdvanceWidth] = useState(String(sample.advanceWidth));
  const [anchorsText, setAnchorsText] = useState(
    JSON.stringify(sample.anchors, null, 2),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");

  const deleted = sample.status === "deleted" || sample.deletedAt != null;
  const inRandomPool = isRandomPoolEligible(sample);

  const handleSave = async () => {
    const weight = Number(randomWeight);
    const nextBaseline = Number(baseline);
    const nextAdvance = Number(advanceWidth);

    if (!Number.isFinite(weight) || weight < 0) {
      setError("Random weight must be zero or greater.");
      return;
    }
    if (!Number.isFinite(nextBaseline) || nextBaseline < 0 || nextBaseline > 1) {
      setError("Baseline must be between 0 and 1.");
      return;
    }
    if (!Number.isFinite(nextAdvance) || nextAdvance <= 0 || nextAdvance > 4) {
      setError("Advance width must be greater than 0 and no more than 4.");
      return;
    }

    let anchors: Record<string, AnchorPoint>;
    try {
      anchors = parseAnchors(anchorsText);
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : "Invalid anchor data.");
      return;
    }

    setBusy(true);
    setError("");
    setSavedMessage("");
    try {
      await onSave(sample.id, {
        status,
        randomWeight: weight,
        baseline: nextBaseline,
        advanceWidth: nextAdvance,
        anchors,
      });
      setSavedMessage("Metadata saved locally.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  };

  const toggleRandomPool = async () => {
    setBusy(true);
    setError("");
    setSavedMessage("");
    try {
      await onSave(sample.id, {
        status: inRandomPool ? "inactive" : "active",
        randomWeight: sample.randomWeight > 0 ? sample.randomWeight : 1,
      });
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : "Could not update random pool.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    const confirmed = window.confirm(
      "Soft-delete this sample? Its stored strokes will remain in local storage, but it will no longer count toward coverage or the random pool.",
    );
    if (!confirmed) return;

    setBusy(true);
    setError("");
    try {
      await onDelete(sample);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete sample.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="library-sample-card">
      <div className="library-sample-card-heading">
        <div>
          <strong>Variant {sample.id.slice(0, 8)}</strong>
          <span>{new Date(sample.createdAt).toLocaleString()}</span>
        </div>
        <Badge tone={deleted ? "neutral" : sample.status === "active" ? "success" : sample.status === "review" ? "warning" : "neutral"}>
          {STATUS_LABELS[deleted ? "deleted" : sample.status]}
        </Badge>
      </div>

      <div className="library-variant-preview">
        <SampleStrokePreview payload={payload} />
      </div>
      <div className="library-sample-meta">
        <span>{sample.sampleType}</span>
        <span>{payload ? payload.strokes.length + " strokes" : "Stroke data unavailable"}</span>
        <span>Revision {sample.revision}</span>
      </div>

      {deleted ? (
        <p className="library-deleted-note">This sample is soft-deleted. It remains stored locally as a tombstone.</p>
      ) : (
        <>
          <div className="library-editor-grid">
            <label className="library-field">
              <span>Status</span>
              <select
                className="library-control"
                onChange={(event) => setStatus(event.target.value as Exclude<GlyphSampleStatus, "deleted">)}
                value={status}
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="review">Review</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <label className="library-field">
              <span>Random weight</span>
              <input
                className="library-control"
                min="0"
                onChange={(event) => setRandomWeight(event.target.value)}
                step="0.1"
                type="number"
                value={randomWeight}
              />
            </label>
            <label className="library-field">
              <span>Baseline (0–1)</span>
              <input
                className="library-control"
                max="1"
                min="0"
                onChange={(event) => setBaseline(event.target.value)}
                step="0.01"
                type="number"
                value={baseline}
              />
            </label>
            <label className="library-field">
              <span>Advance width</span>
              <input
                className="library-control"
                max="4"
                min="0.01"
                onChange={(event) => setAdvanceWidth(event.target.value)}
                step="0.01"
                type="number"
                value={advanceWidth}
              />
            </label>
          </div>

          <label className="library-field library-anchor-field">
            <span>Anchor metadata (JSON)</span>
            <textarea
              className="library-control library-anchor-input"
              onChange={(event) => setAnchorsText(event.target.value)}
              spellCheck={false}
              value={anchorsText}
            />
            <small>Coordinates are normalized between 0 and 1. Example: {"{\"top\":{\"x\":0.5,\"y\":0.1}}"}</small>
          </label>

          {error && <p className="library-inline-error" role="alert">{error}</p>}
          {savedMessage && <p className="library-inline-success" role="status">{savedMessage}</p>}

          <div className="library-sample-actions">
            <Button disabled={busy} onClick={() => void handleSave()} size="sm" variant="primary">
              <Check aria-hidden="true" size={14} />
              Save metadata
            </Button>
            <Button disabled={busy} onClick={() => void toggleRandomPool()} size="sm" variant="secondary">
              {inRandomPool ? "Remove from random pool" : "Add to random pool"}
            </Button>
            <Button disabled={busy} onClick={() => void handleDelete()} size="sm" variant="danger">
              <Trash2 aria-hidden="true" size={14} />
              Soft delete
            </Button>
          </div>
        </>
      )}
    </article>
  );
}

function GlyphTile({
  row,
  onSelect,
  selected,
}: {
  row: GlyphLibraryRow;
  onSelect: (glyph: GlyphCatalog) => void;
  selected: boolean;
}) {
  return (
    <button
      aria-label={"Open glyph " + row.glyph.character + ", " + row.glyph.codePoint}
      aria-pressed={selected}
      className={selected ? "library-glyph-tile library-glyph-tile-selected" : "library-glyph-tile"}
      onClick={() => onSelect(row.glyph)}
      type="button"
    >
      <span className="library-glyph-character">{row.glyph.character}</span>
      <span className="library-glyph-code">{row.glyph.codePoint}</span>
      <span className="library-glyph-label">
        {SCRIPT_LABELS[row.glyph.script]} · {CATEGORY_LABELS[row.glyph.category]}
      </span>
      <span className="library-glyph-count">
        {row.activeSampleCount} active / {row.samples.length} total
      </span>
      <Badge tone={coverageTone(row.coverage)}>{COVERAGE_LABELS[row.coverage]}</Badge>
    </button>
  );
}

export function GlyphLibraryWorkspace() {
  const [glyphs, setGlyphs] = useState<GlyphCatalog[]>([]);
  const [samples, setSamples] = useState<GlyphSample[]>([]);
  const [compositions, setCompositions] = useState<CompositionSample[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [threshold, setThreshold] = useState(DEFAULT_ADEQUATE_SAMPLE_THRESHOLD);
  const [selectedGlyphId, setSelectedGlyphId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<GlyphLibraryFilters>({
    script: "all",
    category: "all",
    status: "all",
    coverage: "all",
    search: "",
  });
  const [payloads, setPayloads] = useState<Record<string, StrokePayload | undefined>>({});

  const fetchData = useCallback(
    () =>
      localDatabase.transaction(
        "r",
        localDatabase.glyphCatalog,
        localDatabase.glyphSamples,
        localDatabase.compositionSamples,
        async () =>
          Promise.all([
            localDatabase.glyphCatalog.orderBy("codePoint").toArray(),
            localDatabase.glyphSamples.toArray(),
            localDatabase.compositionSamples.toArray(),
          ]),
      ),
    [],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [catalogRecords, sampleRecords, compositionRecords] = await fetchData();
      setGlyphs(catalogRecords);
      setSamples(sampleRecords);
      setCompositions(compositionRecords);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not read local handwriting data.");
    } finally {
      setLoading(false);
    }
  }, [fetchData]);

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        const [catalogRecords, sampleRecords, compositionRecords] = await fetchData();
        if (cancelled) return;
        setGlyphs(catalogRecords);
        setSamples(sampleRecords);
        setCompositions(compositionRecords);
        setError("");
        setLoading(false);
      } catch (loadError) {
        if (cancelled) return;
        setError(loadError instanceof Error ? loadError.message : "Could not read local handwriting data.");
        setLoading(false);
      }
    };

    void initialize();
    return () => {
      cancelled = true;
    };
  }, [fetchData]);

  const rows = useMemo(
    () => buildGlyphLibraryRows(glyphs, samples, threshold),
    [glyphs, samples, threshold],
  );
  const visibleRows = useMemo(
    () => filterGlyphLibraryRows(rows, filters),
    [rows, filters],
  );
  const coverage = useMemo(() => summarizeGlyphCoverage(rows), [rows]);
  const compositionCoverage = useMemo(
    () => summarizeCompositionCoverage(compositions),
    [compositions],
  );

  const pageCount = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pagedRows = visibleRows.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const selectedGlyph = glyphs.find((glyph) => glyph.id === selectedGlyphId);
  const selectedSamples = useMemo(
    () =>
      samples
        .filter((sample) => sample.glyphId === selectedGlyphId)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    [samples, selectedGlyphId],
  );

  useEffect(() => {
    if (!selectedGlyphId) return;
    let cancelled = false;

    const loadPayloads = async () => {
      const entries = await Promise.all(
        selectedSamples.map(async (sample) => [
          sample.id,
          await localDatabase.strokePayloads.get(sample.strokePayloadId),
        ] as const),
      );
      if (!cancelled) {
        setPayloads(Object.fromEntries(entries));
      }
    };

    void loadPayloads().catch(() => {
      if (!cancelled) setPayloads({});
    });

    return () => {
      cancelled = true;
    };
  }, [selectedGlyphId, selectedSamples]);

  const updateFilter = <K extends keyof GlyphLibraryFilters>(
    key: K,
    value: GlyphLibraryFilters[K],
  ) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const updateSample = async (id: string, changes: GlyphSampleUpdate) => {
    await new DexieGlyphSampleRepository(localDatabase).update(id, changes);
    await loadData();
  };

  const softDeleteSample = async (sample: GlyphSample) => {
    await new DexieGlyphSampleRepository(localDatabase).softDelete(sample.id);
    await loadData();
  };

  const clearFilters = () => {
    setFilters({
      script: "all",
      category: "all",
      status: "all",
      coverage: "all",
      search: "",
    });
    setPage(1);
  };

  return (
    <section className="page-stack library-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">LOCAL DATASET</p>
          <h1>Glyph Library</h1>
          <p className="page-description">
            Browse real handwriting records, compare variants and manage dataset readiness on this device.
          </p>
        </div>
        <Link className="button button-primary button-sm library-collect-link" href="/collect">
          Collect samples
        </Link>
      </div>

      {error && (
        <ErrorState
          description={error}
          title="Could not load the local library"
          action={<Button onClick={() => void loadData()} size="sm" variant="secondary">Retry</Button>}
        />
      )}

      {loading ? (
        <LoadingState label="Reading your local glyph catalog and samples…" />
      ) : error ? null : glyphs.length === 0 ? (
        <div className="surface-card library-empty-panel">
          <EmptyState
            description="No glyph catalog records exist yet. Save a handwriting sample in Collect to create the first record. Nothing is pre-filled or fabricated."
            icon={BookOpen}
            title="Your Glyph Library is empty"
            action={<Link className="button button-primary button-sm" href="/collect">Go to Collect</Link>}
          />
        </div>
      ) : (
        <>
          <div className="library-summary-grid">
            <div className="surface-card library-summary-card">
              <span>Catalog glyphs</span>
              <strong>{coverage.totalGlyphs}</strong>
              <small>Distinct catalog entries</small>
            </div>
            <div className="surface-card library-summary-card">
              <span>Adequate coverage</span>
              <strong>{coverage.adequateGlyphs}</strong>
              <small>At or above {threshold} active samples</small>
            </div>
            <div className="surface-card library-summary-card">
              <span>Low / missing</span>
              <strong>{coverage.lowGlyphs + coverage.missingGlyphs}</strong>
              <small>{coverage.lowGlyphs} low · {coverage.missingGlyphs} missing</small>
            </div>
            <div className="surface-card library-summary-card">
              <span>Random pool</span>
              <strong>{coverage.randomPoolSamples}</strong>
              <small>Active samples with weight above zero</small>
            </div>
          </div>

          <section aria-label="Coverage analyzer" className="surface-card library-coverage-panel">
            <div className="library-section-heading">
              <div>
                <p className="eyebrow">COVERAGE ANALYZER</p>
                <h2>Single-glyph coverage</h2>
                <p>Only samples with Active status and no deletion marker count toward coverage.</p>
              </div>
              <label className="library-threshold-field">
                <span>Adequate at</span>
                <span className="library-threshold-input-wrap">
                  <input
                    aria-label="Adequate sample threshold"
                    className="library-control"
                    max="1000"
                    min="1"
                    onChange={(event) => {
                      const nextValue = Number(event.target.value);
                      if (Number.isFinite(nextValue) && nextValue >= 1 && nextValue <= 1000) {
                        setThreshold(Math.floor(nextValue));
                        setPage(1);
                      }
                    }}
                    type="number"
                    value={threshold}
                  />
                  <small>active samples / glyph</small>
                </span>
              </label>
            </div>
            <div className="library-coverage-track" aria-label="Glyph coverage distribution">
              <div
                className="library-coverage-segment library-coverage-adequate"
                style={{ width: coverage.totalGlyphs ? (coverage.adequateGlyphs / coverage.totalGlyphs * 100) + "%" : "0%" }}
                title={"Adequate: " + coverage.adequateGlyphs}
              />
              <div
                className="library-coverage-segment library-coverage-low"
                style={{ width: coverage.totalGlyphs ? (coverage.lowGlyphs / coverage.totalGlyphs * 100) + "%" : "0%" }}
                title={"Low: " + coverage.lowGlyphs}
              />
              <div
                className="library-coverage-segment library-coverage-missing"
                style={{ width: coverage.totalGlyphs ? (coverage.missingGlyphs / coverage.totalGlyphs * 100) + "%" : "0%" }}
                title={"Missing: " + coverage.missingGlyphs}
              />
            </div>
            <div className="library-coverage-legend">
              <span><i className="library-legend-dot library-coverage-adequate" />Adequate <strong>{coverage.adequateGlyphs}</strong></span>
              <span><i className="library-legend-dot library-coverage-low" />Low <strong>{coverage.lowGlyphs}</strong></span>
              <span><i className="library-legend-dot library-coverage-missing" />Missing <strong>{coverage.missingGlyphs}</strong></span>
            </div>
          </section>

          <section className="surface-card library-browser-panel">
            <div className="library-section-heading">
              <div>
                <p className="eyebrow">GLYPH CATALOG</p>
                <h2>Browse characters</h2>
                <p>{visibleRows.length} matching glyphs from {glyphs.length} catalog records.</p>
              </div>
              <button className="library-reset-button" onClick={clearFilters} type="button">
                <X aria-hidden="true" size={14} />
                Clear filters
              </button>
            </div>

            <div className="library-filter-grid">
              <label className="library-field library-search-field">
                <span>Search character, code point or metadata</span>
                <span className="library-search-input-wrap">
                  <Search aria-hidden="true" size={16} />
                  <input
                    className="library-control"
                    onChange={(event) => updateFilter("search", event.target.value)}
                    placeholder="e.g. ก, U+0E01, Thai, vowel"
                    type="search"
                    value={filters.search}
                  />
                </span>
              </label>
              <label className="library-field">
                <span>Script</span>
                <select className="library-control" onChange={(event) => updateFilter("script", event.target.value as GlyphScript | "all")} value={filters.script}>
                  <option value="all">All scripts</option>
                  <option value="thai">Thai</option>
                  <option value="latin">Latin</option>
                  <option value="common">Common</option>
                </select>
              </label>
              <label className="library-field">
                <span>Category</span>
                <select className="library-control" onChange={(event) => updateFilter("category", event.target.value as GlyphCategory | "all")} value={filters.category}>
                  <option value="all">All categories</option>
                  {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="library-field">
                <span>Sample status</span>
                <select className="library-control" onChange={(event) => updateFilter("status", event.target.value as GlyphLibraryFilters["status"])} value={filters.status}>
                  <option value="all">Any status</option>
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="library-field">
                <span>Coverage</span>
                <select className="library-control" onChange={(event) => updateFilter("coverage", event.target.value as CoverageFilter)} value={filters.coverage}>
                  <option value="all">All coverage</option>
                  <option value="missing">Missing</option>
                  <option value="low">Low</option>
                  <option value="adequate">Adequate</option>
                </select>
              </label>
            </div>

            {pagedRows.length === 0 ? (
              <EmptyState
                description="Try changing the search or filters. No matching catalog entries were found."
                icon={CircleHelp}
                title="No matching glyphs"
                action={<Button onClick={clearFilters} size="sm" variant="secondary">Clear filters</Button>}
              />
            ) : (
              <div className="library-glyph-grid">
                {pagedRows.map((row) => (
                  <GlyphTile
                    key={row.glyph.id}
                    onSelect={(glyph) => setSelectedGlyphId(glyph.id)}
                    row={row}
                    selected={selectedGlyphId === row.glyph.id}
                  />
                ))}
              </div>
            )}

            <div className="library-pagination">
              <span>Page {currentPage} of {pageCount} · Showing {pagedRows.length} of {visibleRows.length}</span>
              <div>
                <Button disabled={currentPage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} size="sm" variant="secondary">
                  <ArrowLeft aria-hidden="true" size={14} />
                  Previous
                </Button>
                <Button disabled={currentPage >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))} size="sm" variant="secondary">
                  Next
                  <ArrowRight aria-hidden="true" size={14} />
                </Button>
              </div>
            </div>
          </section>

          <section className="surface-card library-composition-panel">
            <div className="library-section-heading">
              <div>
                <p className="eyebrow">COMPOSITION DATASET</p>
                <h2>Word and composition coverage</h2>
                <p>Tracked separately from single-glyph records. Counts are based on saved active composition samples.</p>
              </div>
              <div className="library-composition-stats">
                <strong>{compositionCoverage.distinctTexts}</strong>
                <span>unique texts</span>
                <strong>{compositionCoverage.activeSamples}</strong>
                <span>active samples</span>
              </div>
            </div>
            {compositionCoverage.latestSamples.length > 0 ? (
              <div className="library-composition-list">
                {compositionCoverage.latestSamples.map((composition) => (
                  <div className="library-composition-item" key={composition.id}>
                    <strong>{composition.text}</strong>
                    <span>{composition.contextType}</span>
                    <small>{new Date(composition.createdAt).toLocaleDateString()}</small>
                  </div>
                ))}
              </div>
            ) : (
              <p className="library-no-composition">
                No active composition or word samples are stored yet. This is separate from the single-grapheme capture workflow.
              </p>
            )}
            <p className="library-composition-note">
              Missing word coverage cannot be calculated until a target word list or composition catalog exists; this panel reports only records actually stored.
            </p>
          </section>
        </>
      )}

      <Dialog
        description={selectedGlyph ? selectedGlyph.codePoint + " · " + SCRIPT_LABELS[selectedGlyph.script] + " · " + CATEGORY_LABELS[selectedGlyph.category] : undefined}
        onClose={() => setSelectedGlyphId(null)}
        open={Boolean(selectedGlyph)}
        title={selectedGlyph ? "Glyph details · " + selectedGlyph.character : "Glyph details"}
      >
        {selectedGlyph && (
          <div className="library-detail-content">
            <div className="library-detail-hero">
              <span>{selectedGlyph.character}</span>
              <div>
                <strong>{selectedGlyph.character}</strong>
                <small>{selectedGlyph.codePoint}</small>
                <small>{selectedSamples.length} saved variants · {selectedSamples.filter(isRandomPoolEligible).length} in random pool</small>
              </div>
            </div>
            {selectedSamples.length === 0 ? (
              <EmptyState
                description="This catalog entry has no saved handwriting samples."
                icon={BookOpen}
                title="No variants yet"
                action={<Link className="button button-primary button-sm" href="/collect">Collect a sample</Link>}
              />
            ) : (
              <>
                <div className="library-compare-heading">
                  <h3>Variant comparison</h3>
                  <span>Same preview frame and fit scale</span>
                </div>
                <p className="library-compare-note">
                  Each raw stroke is drawn from its normalized coordinates. Stored strokes are displayed without smoothing or modification.
                </p>
                <div className="library-variant-list">
                  {selectedSamples.map((sample) => (
                    <SampleEditor
                      key={sample.id + "-" + sample.updatedAt}
                      onDelete={softDeleteSample}
                      onSave={updateSample}
                      payload={payloads[sample.id]}
                      sample={sample}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </Dialog>
    </section>
  );
}
