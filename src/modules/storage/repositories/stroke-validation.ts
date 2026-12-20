import type { StrokePayload } from "../../glyphs/glyph-types";

export function validateStrokePayload(payload: StrokePayload): void {
  if (payload.coordinateSpace !== "normalized-v1") {
    throw new Error("Unsupported stroke coordinate space.");
  }

  if (
    !Number.isFinite(payload.canvasWidth) ||
    !Number.isFinite(payload.canvasHeight) ||
    payload.canvasWidth <= 0 ||
    payload.canvasHeight <= 0
  ) {
    throw new Error("Stroke canvas dimensions must be positive numbers.");
  }

  if (!payload.rawChecksum.trim()) {
    throw new Error("Stroke payload checksum must not be empty.");
  }

  if (payload.strokes.length === 0) {
    throw new Error("A stroke payload must contain at least one stroke.");
  }

  for (const stroke of payload.strokes) {
    if (!Number.isFinite(stroke.width) || stroke.width <= 0) {
      throw new Error("Stroke width must be a positive number.");
    }

    if (stroke.points.length === 0) {
      throw new Error("Each stroke must contain at least one point.");
    }

    for (const point of stroke.points) {
      if (
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        point.x < 0 ||
        point.x > 1 ||
        point.y < 0 ||
        point.y > 1 ||
        !Number.isFinite(point.t) ||
        point.t < 0
      ) {
        throw new Error("Stroke points must use valid normalized coordinates and timestamps.");
      }

      if (
        point.p !== undefined &&
        (!Number.isFinite(point.p) || point.p < 0 || point.p > 1)
      ) {
        throw new Error("Pressure values must be between 0 and 1.");
      }
    }
  }

  if (!payload.pressureSupported) {
    const hasPressure = payload.strokes.some((stroke) =>
      stroke.points.some((point) => point.p !== undefined),
    );

    if (hasPressure) {
      throw new Error("Pressure values must be omitted when the device does not supply pressure.");
    }
  }
}
