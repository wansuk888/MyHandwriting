import type { RawStroke } from "../glyphs/glyph-types";

export interface CaptureHistoryState {
  strokes: RawStroke[];
  undoStack: RawStroke[][];
  redoStack: RawStroke[][];
}

export type CaptureHistoryAction =
  | { type: "add"; stroke: RawStroke }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "clear" }
  | { type: "reset" };

export function createCaptureHistoryState(): CaptureHistoryState {
  return { strokes: [], undoStack: [], redoStack: [] };
}

export function captureHistoryReducer(
  state: CaptureHistoryState,
  action: CaptureHistoryAction,
): CaptureHistoryState {
  if (action.type === "reset") return createCaptureHistoryState();

  if (action.type === "add") {
    return {
      strokes: [...state.strokes, action.stroke],
      undoStack: [...state.undoStack, state.strokes],
      redoStack: [],
    };
  }

  if (action.type === "clear") {
    if (state.strokes.length === 0) return state;
    return {
      strokes: [],
      undoStack: [...state.undoStack, state.strokes],
      redoStack: [],
    };
  }

  if (action.type === "undo") {
    if (state.undoStack.length === 0) return state;
    const previous = state.undoStack[state.undoStack.length - 1];
    return {
      strokes: previous,
      undoStack: state.undoStack.slice(0, -1),
      redoStack: [...state.redoStack, state.strokes],
    };
  }

  if (state.redoStack.length === 0) return state;
  const next = state.redoStack[state.redoStack.length - 1];
  return {
    strokes: next,
    undoStack: [...state.undoStack, state.strokes],
    redoStack: state.redoStack.slice(0, -1),
  };
}
