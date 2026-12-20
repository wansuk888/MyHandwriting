import { describe, expect, it } from "vitest";
import type { RawStroke } from "../../src/modules/glyphs/glyph-types";
import {
  captureHistoryReducer,
  createCaptureHistoryState,
} from "../../src/modules/capture/capture-history";
import {
  createNormalizedPoint,
  finalizeStroke,
  getSingleGrapheme,
  normalizePointerType,
} from "../../src/modules/capture/stroke-recorder";

const rect = { left: 10, top: 20, width: 100, height: 200 };

function makeStroke(pointerType: "pen" | "touch" | "mouse" = "mouse"): RawStroke {
  return {
    pointerType,
    width: 4,
    color: "#202522",
    points: [{ x: 0.2, y: 0.4, t: 0 }],
  };
}

describe("pointer capture normalization", () => {
  it.each(["pen", "touch", "mouse"] as const)("records the %s pointer type", (pointerType) => {
    const point = createNormalizedPoint(
      {
        clientX: 60,
        clientY: 120,
        elapsedTime: 42,
        pointerType,
        pressure: 0.5,
      },
      rect,
    );
    expect(point).toMatchObject({ x: 0.5, y: 0.5, t: 42 });
    expect(normalizePointerType(pointerType)).toBe(pointerType);
  });

  it("records non-default pressure and pen tilt reported by a pointer", () => {
    const point = createNormalizedPoint(
      {
        clientX: 60,
        clientY: 120,
        elapsedTime: 19,
        pointerType: "pen",
        pressure: 0.73,
        tiltX: 12,
        tiltY: -8,
      },
      rect,
    );
    expect(point.p).toBe(0.73);
    expect(point.tiltX).toBe(12);
    expect(point.tiltY).toBe(-8);
  });

  it("does not invent pressure for mouse or default pressure values", () => {
    const mousePoint = createNormalizedPoint(
      { clientX: 60, clientY: 120, elapsedTime: 10, pointerType: "mouse", pressure: 0.8 },
      rect,
    );
    const defaultPenPoint = createNormalizedPoint(
      { clientX: 60, clientY: 120, elapsedTime: 10, pointerType: "pen", pressure: 0.5 },
      rect,
    );
    const unavailableTouchPoint = createNormalizedPoint(
      { clientX: 60, clientY: 120, elapsedTime: 10, pointerType: "touch", pressure: 0 },
      rect,
    );

    expect(mousePoint.p).toBeUndefined();
    expect(defaultPenPoint.p).toBeUndefined();
    expect(unavailableTouchPoint.p).toBeUndefined();
  });

  it("normalizes the same relative location after a canvas resize", () => {
    const smallRect = { left: 0, top: 0, width: 200, height: 100 };
    const largeRect = { left: 50, top: 30, width: 600, height: 300 };
    const first = createNormalizedPoint(
      { clientX: 80, clientY: 60, elapsedTime: 0, pointerType: "mouse" },
      smallRect,
    );
    const afterResize = createNormalizedPoint(
      { clientX: 290, clientY: 210, elapsedTime: 25, pointerType: "mouse" },
      largeRect,
    );

    expect(first.x).toBeCloseTo(afterResize.x);
    expect(first.y).toBeCloseTo(afterResize.y);
    expect(first).toMatchObject({ x: 0.4, y: 0.6 });
  });

  it("clamps points to normalized canvas bounds", () => {
    const point = createNormalizedPoint(
      { clientX: 500, clientY: -10, elapsedTime: -1, pointerType: "mouse" },
      rect,
    );
    expect(point).toMatchObject({ x: 1, y: 0, t: 0 });
  });

  it("preserves a partial stroke when a pointer is cancelled", () => {
    const stroke = finalizeStroke(
      [
        { x: 0.2, y: 0.3, t: 0 },
        { x: 0.4, y: 0.5, t: 16 },
      ],
      "touch",
      4,
      "#202522",
      "pointercancel",
    );
    expect(stroke?.pointerType).toBe("touch");
    expect(stroke?.points).toHaveLength(2);
  });
});

describe("capture history", () => {
  it("supports undo and redo for completed strokes", () => {
    const first = makeStroke("mouse");
    const second = makeStroke("pen");
    let state = createCaptureHistoryState();

    state = captureHistoryReducer(state, { type: "add", stroke: first });
    state = captureHistoryReducer(state, { type: "add", stroke: second });
    expect(state.strokes).toHaveLength(2);

    state = captureHistoryReducer(state, { type: "undo" });
    expect(state.strokes).toEqual([first]);

    state = captureHistoryReducer(state, { type: "redo" });
    expect(state.strokes).toEqual([first, second]);
  });

  it("makes Clear undoable and clears redo history after a new stroke", () => {
    const first = makeStroke();
    const second = makeStroke("touch");
    let state = createCaptureHistoryState();

    state = captureHistoryReducer(state, { type: "add", stroke: first });
    state = captureHistoryReducer(state, { type: "clear" });
    expect(state.strokes).toHaveLength(0);

    state = captureHistoryReducer(state, { type: "undo" });
    expect(state.strokes).toEqual([first]);

    state = captureHistoryReducer(state, { type: "redo" });
    expect(state.strokes).toHaveLength(0);

    state = captureHistoryReducer(state, { type: "add", stroke: second });
    expect(state.strokes).toEqual([second]);
    expect(state.redoStack).toHaveLength(0);
  });
});

describe("capture target", () => {
  it("accepts one Thai grapheme including combining marks", () => {
    expect(getSingleGrapheme("ก่")).toBe("ก่");
  });

  it("rejects blank text and more than one grapheme", () => {
    expect(getSingleGrapheme("   ")).toBeNull();
    expect(getSingleGrapheme("กข")).toBeNull();
  });
});
