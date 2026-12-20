"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  Check,
  Eraser,
  Hand,
  MousePointer2,
  PenLine,
  Redo2,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  captureHistoryReducer,
  createCaptureHistoryState,
} from "@/modules/capture/capture-history";
import {
  calculateBoundingBox,
  classifyGlyph,
  createRawChecksum,
  formatCodePoint,
  getSingleGrapheme,
} from "@/modules/capture/stroke-recorder";
import type {
  GlyphCatalog,
  GlyphSample,
  RawStroke,
  StrokePayload,
} from "@/modules/glyphs/glyph-types";
import { createIsoTimestamp, createUuid } from "@/modules/storage/id";
import { localDatabase } from "@/modules/storage/db";
import {
  DexieGlyphCatalogRepository,
  DexieGlyphSampleRepository,
} from "@/modules/storage/repositories";
import { WritingCanvas } from "./writing-canvas";

const PEN_COLORS = [
  { label: "Ink black", value: "#202522" },
  { label: "Blue", value: "#315f91" },
  { label: "Dark blue", value: "#293d73" },
  { label: "Red", value: "#9e3f37" },
];

type InputMethod = "pen" | "touch" | "mouse" | null;

function getInputMethodLabel(value: InputMethod): string {
  if (value === "pen") return "Stylus";
  if (value === "touch") return "Touch";
  if (value === "mouse") return "Mouse";
  return "Not detected yet";
}

export function CollectWorkspace() {
  const [history, dispatch] = useReducer(captureHistoryReducer, undefined, createCaptureHistoryState);
  const [targetText, setTargetText] = useState("ก");
  const [targetError, setTargetError] = useState("");
  const [penWidth, setPenWidth] = useState(4);
  const [penColor, setPenColor] = useState(PEN_COLORS[0].value);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [isDirty, setIsDirty] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedId, setLastSavedId] = useState<string | null>(null);
  const [lastInputMethod, setLastInputMethod] = useState<InputMethod>(null);
  const [saveError, setSaveError] = useState("");
  const dirtyRef = useRef(false);

  const catalogRepository = useMemo(
    () => new DexieGlyphCatalogRepository(localDatabase),
    [],
  );
  const sampleRepository = useMemo(
    () => new DexieGlyphSampleRepository(localDatabase),
    [],
  );

  const markDirty = () => {
    dirtyRef.current = true;
    setIsDirty(true);
    setIsSaved(false);
    setSaveError("");
  };

  const markClean = () => {
    dirtyRef.current = false;
    setIsDirty(false);
  };

  const onCanvasSizeChange = useCallback((width: number, height: number) => {
    setCanvasSize((current) => {
      if (current.width === width && current.height === height) return current;
      return { width, height };
    });
  }, []);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };

    const handleInternalNavigation = (event: MouseEvent) => {
      if (!dirtyRef.current || !(event.target instanceof Element)) return;
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank") return;

      const destination = new URL(anchor.href, window.location.href);
      if (
        destination.origin !== window.location.origin ||
        destination.href === window.location.href
      ) {
        return;
      }

      const shouldLeave = window.confirm(
        "You have an unsaved handwriting draft. Leave this page and discard the current changes?",
      );
      if (!shouldLeave) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      } else {
        dirtyRef.current = false;
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleInternalNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleInternalNavigation, true);
    };
  }, []);

  const handleStrokeComplete = (stroke: RawStroke) => {
    dispatch({ type: "add", stroke });
    markDirty();
    setLastInputMethod(stroke.pointerType);
  };

  const handleUndo = () => {
    if (history.undoStack.length === 0) return;
    dispatch({ type: "undo" });
    markDirty();
  };

  const handleRedo = () => {
    if (history.redoStack.length === 0) return;
    dispatch({ type: "redo" });
    markDirty();
  };

  const handleClear = () => {
    if (history.strokes.length === 0) return;
    dispatch({ type: "clear" });
    markDirty();
  };

  const handleDiscard = () => {
    if (isDirty && !window.confirm("Discard this unsaved handwriting draft?")) return;
    dispatch({ type: "reset" });
    markClean();
    setIsSaved(false);
    setTargetError("");
    setSaveError("");
    setLastSavedId(null);
  };

  const handleSave = async () => {
    const grapheme = getSingleGrapheme(targetText);
    if (!grapheme) {
      setTargetError("Enter one character or one grapheme at a time.");
      return;
    }
    if (history.strokes.length === 0 || isSaving) return;

    setTargetError("");
    setSaveError("");
    setIsSaving(true);

    try {
      const codePoint = formatCodePoint(grapheme);
      let catalog = await catalogRepository.getByCodePoint(codePoint);

      if (!catalog) {
        const classification = classifyGlyph(grapheme);
        const newCatalog: GlyphCatalog = {
          id: createUuid(),
          codePoint,
          character: grapheme,
          script: classification.script,
          category: classification.category,
          markClass: null,
          defaultAdvance: null,
          createdAt: createIsoTimestamp(),
        };

        try {
          await catalogRepository.create(newCatalog);
          catalog = newCatalog;
        } catch (error) {
          catalog = await catalogRepository.getByCodePoint(codePoint);
          if (!catalog) throw error;
        }
      }

      const now = createIsoTimestamp();
      const sampleId = createUuid();
      const payloadId = createUuid();
      const strokes = history.strokes;
      const boundingBox = calculateBoundingBox(strokes);
      const allPoints = strokes.flatMap((stroke) => stroke.points);
      const baseline = allPoints.reduce(
        (maximum, point) => Math.max(maximum, point.y),
        0,
      );

      const sample: GlyphSample = {
        id: sampleId,
        glyphId: catalog.id,
        sampleType: Array.from(grapheme).length > 1 ? "grapheme" : "glyph",
        sourceText: grapheme,
        status: "draft",
        qualityScore: null,
        randomWeight: 1,
        baseline,
        advanceWidth: Math.max(0.1, Math.min(1, boundingBox.width + 0.12)),
        anchors: {},
        boundingBox,
        strokePayloadId: payloadId,
        createdAt: now,
        updatedAt: now,
        revision: 1,
        deletedAt: null,
      };

      const payload: StrokePayload = {
        id: payloadId,
        sampleId,
        coordinateSpace: "normalized-v1",
        canvasWidth: Math.max(1, canvasSize.width),
        canvasHeight: Math.max(1, canvasSize.height),
        pressureSupported: strokes.some((stroke) =>
          stroke.points.some((point) => point.p !== undefined),
        ),
        pointerTypes: Array.from(new Set(strokes.map((stroke) => stroke.pointerType))),
        strokes,
        rawChecksum: createRawChecksum(strokes),
        createdAt: now,
      };

      await sampleRepository.createWithStroke(sample, payload);
      markClean();
      setIsSaved(true);
      setLastSavedId(sampleId);
    } catch {
      setSaveError(
        "The sample could not be saved locally. Your drawing is still here; check browser storage and try again.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const grapheme = getSingleGrapheme(targetText);
  const pressureCaptured = history.strokes.some((stroke) =>
    stroke.points.some((point) => point.p !== undefined),
  );
  const InputMethodIcon =
    lastInputMethod === "pen"
      ? PenLine
      : lastInputMethod === "touch"
        ? Hand
        : MousePointer2;

  return (
    <section className="page-stack collect-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">DIGITAL HANDWRITING</p>
          <h1>Collect</h1>
          <p className="page-description">
            Write a character naturally. Raw vector strokes are stored in this browser only.
          </p>
        </div>
        <Badge tone={isSaved && !isDirty ? "success" : isDirty ? "warning" : "neutral"}>
          {isSaved && !isDirty ? "Saved locally" : isDirty ? "Draft · Unsaved" : "Local dataset"}
        </Badge>
      </div>

      <div className="collect-layout">
        <section aria-label="Handwriting capture" className="surface-card collect-main-panel">
          <div className="collect-prompt-row">
            <div className="collect-target-field">
              <label className="field-label" htmlFor="collect-target">Character or grapheme</label>
              <Input
                aria-describedby="collect-target-help"
                aria-invalid={targetError ? true : undefined}
                autoComplete="off"
                id="collect-target"
                maxLength={12}
                onChange={(event) => {
                  setTargetText(event.target.value);
                  setTargetError("");
                  if (history.strokes.length > 0) markDirty();
                }}
                placeholder="Type one character, e.g. ก"
                value={targetText}
              />
              <span
                className={targetError ? "field-message field-error" : "field-message"}
                id="collect-target-help"
              >
                {targetError || "One character or one grapheme per sample, including Thai marks."}
              </span>
            </div>

            <div aria-label="Writing target preview" className="collect-target-preview">
              <span className="collect-target-preview-label">WRITE THIS</span>
              <strong>{grapheme ?? "?"}</strong>
            </div>
          </div>

          <div className="collect-canvas-heading">
            <div>
              <h2>Writing canvas</h2>
              <p>Use a stylus, finger, or mouse. Draw inside the writing area.</p>
            </div>
            <span className="collect-stroke-count">
              {history.strokes.length} {history.strokes.length === 1 ? "stroke" : "strokes"}
            </span>
          </div>

          <div className="writing-canvas-frame">
            <WritingCanvas
              onCanvasSizeChange={onCanvasSizeChange}
              onStrokeComplete={handleStrokeComplete}
              penColor={penColor}
              penWidth={penWidth}
              strokes={history.strokes}
            />
            {history.strokes.length === 0 && (
              <div className="writing-canvas-empty" aria-hidden="true">
                <PenLine size={19} strokeWidth={1.6} />
                <span>Start writing here</span>
              </div>
            )}
          </div>

          <div className="collect-tool-row">
            <div className="collect-pen-controls">
              <label className="collect-control">
                <span>Pen width</span>
                <span className="collect-range-control">
                  <input
                    aria-label="Pen width"
                    max="12"
                    min="1"
                    onChange={(event) => setPenWidth(Number(event.target.value))}
                    type="range"
                    value={penWidth}
                  />
                  <output>{penWidth}px</output>
                </span>
              </label>

              <label className="collect-control collect-color-control">
                <span>Ink color</span>
                <span className="collect-color-options">
                  {PEN_COLORS.map((color) => (
                    <button
                      aria-label={color.label}
                      aria-pressed={penColor === color.value}
                      className={
                        penColor === color.value
                          ? "collect-color-swatch collect-color-swatch-active"
                          : "collect-color-swatch"
                      }
                      key={color.value}
                      onClick={() => setPenColor(color.value)}
                      style={{ backgroundColor: color.value }}
                      type="button"
                    />
                  ))}
                  <input
                    aria-label="Custom ink color"
                    className="collect-custom-color"
                    onChange={(event) => setPenColor(event.target.value)}
                    type="color"
                    value={penColor}
                  />
                </span>
              </label>
            </div>

            <div className="collect-action-row">
              <Button
                disabled={history.undoStack.length === 0 || isSaving}
                onClick={handleUndo}
                size="sm"
                variant="secondary"
              >
                <Undo2 aria-hidden="true" size={15} />
                Undo
              </Button>
              <Button
                disabled={history.redoStack.length === 0 || isSaving}
                onClick={handleRedo}
                size="sm"
                variant="secondary"
              >
                <Redo2 aria-hidden="true" size={15} />
                Redo
              </Button>
              <Button
                disabled={history.strokes.length === 0 || isSaving}
                onClick={handleClear}
                size="sm"
                variant="secondary"
              >
                <Eraser aria-hidden="true" size={15} />
                Clear
              </Button>
              <Button
                disabled={!isDirty || isSaving}
                onClick={handleDiscard}
                size="sm"
                variant="ghost"
              >
                <Trash2 aria-hidden="true" size={15} />
                Discard
              </Button>
              <Button
                disabled={!grapheme || history.strokes.length === 0 || isSaving}
                onClick={handleSave}
                size="sm"
                variant="primary"
              >
                {isSaved && !isDirty ? <Check aria-hidden="true" size={15} /> : <Save aria-hidden="true" size={15} />}
                {isSaving ? "Saving…" : isSaved && !isDirty ? "Saved" : "Save sample"}
              </Button>
            </div>
          </div>

          {saveError && (
            <div aria-live="assertive" className="state-message state-message-error" role="alert">
              <div>
                <strong>Save failed</strong>
                <p>{saveError}</p>
              </div>
            </div>
          )}

          {lastSavedId && isSaved && !isDirty && (
            <p className="collect-saved-reference" role="status">
              <Check aria-hidden="true" size={14} />
              Saved sample {lastSavedId.slice(0, 8)} locally.
            </p>
          )}
        </section>

        <aside className="collect-side-panel">
          <section className="surface-card collect-aside-card">
            <p className="eyebrow">TARGET</p>
            <div className="collect-aside-glyph">{grapheme ?? "?"}</div>
            <p className="collect-aside-copy">
              Write the target once in your natural style. Each Save creates a separate sample variant.
            </p>
          </section>

          <section className="surface-card collect-aside-card">
            <h2>Capture details</h2>
            <div className="collect-detail-row">
              <span>Input method</span>
              <strong><InputMethodIcon aria-hidden="true" size={14} /> {getInputMethodLabel(lastInputMethod)}</strong>
            </div>
            <div className="collect-detail-row">
              <span>Pressure data</span>
              <strong>{pressureCaptured ? "Captured" : "Not recorded"}</strong>
            </div>
            <div className="collect-detail-row">
              <span>Canvas size</span>
              <strong>{canvasSize.width > 0 ? canvasSize.width + " × " + canvasSize.height : "Measuring…"}</strong>
            </div>
            <div className="collect-detail-row">
              <span>Storage</span>
              <strong>On this device</strong>
            </div>
          </section>

          <section className="surface-card collect-aside-card">
            <h2>Writing tips</h2>
            <ul className="collect-tips-list">
              <li>Keep the character within the canvas.</li>
              <li>Write naturally; avoid forcing every sample to look identical.</li>
              <li>Use Undo or Clear before saving to correct a stroke.</li>
              <li>Pressure is saved only when the pointer reports non-default pressure values.</li>
            </ul>
          </section>
        </aside>
      </div>
    </section>
  );
}
