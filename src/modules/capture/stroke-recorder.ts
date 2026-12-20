import type {
  BoundingBox,
  GlyphCategory,
  GlyphScript,
  PointerType,
  RawStroke,
  StrokePoint,
} from "../glyphs/glyph-types";

export interface CaptureRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PointerSampleInput {
  clientX: number;
  clientY: number;
  elapsedTime: number;
  pointerType: string;
  pressure?: number;
  tiltX?: number;
  tiltY?: number;
  twist?: number;
}

export type StrokeEndReason = "pointerup" | "pointercancel" | "lostpointercapture";

export function normalizePointerType(pointerType: string): PointerType {
  if (pointerType === "pen" || pointerType === "touch" || pointerType === "mouse") {
    return pointerType;
  }
  return "mouse";
}

export function createNormalizedPoint(input: PointerSampleInput, rect: CaptureRect): StrokePoint {
  if (rect.width <= 0 || rect.height <= 0) {
    throw new Error("The writing canvas has no measurable area.");
  }

  const point: StrokePoint = {
    x: Math.min(1, Math.max(0, (input.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (input.clientY - rect.top) / rect.height)),
    t: Math.max(0, Math.round(input.elapsedTime)),
  };

  const pointerType = normalizePointerType(input.pointerType);
  const pressure = input.pressure;

  // Browsers commonly report 0.5 as a fallback when a device has no pressure sensor.
  // Only retain non-default values from pen/touch pointers as pressure evidence.
  if (
    pointerType !== "mouse" &&
    typeof pressure === "number" &&
    Number.isFinite(pressure) &&
    pressure > 0 &&
    Math.abs(pressure - 0.5) > 0.001
  ) {
    point.p = Math.min(1, Math.max(0, pressure));
  }

  if (pointerType === "pen") {
    if (typeof input.tiltX === "number" && Number.isFinite(input.tiltX) && input.tiltX !== 0) {
      point.tiltX = input.tiltX;
    }
    if (typeof input.tiltY === "number" && Number.isFinite(input.tiltY) && input.tiltY !== 0) {
      point.tiltY = input.tiltY;
    }
    if (typeof input.twist === "number" && Number.isFinite(input.twist) && input.twist !== 0) {
      point.twist = input.twist;
    }
  }

  return point;
}

export function finalizeStroke(
  points: StrokePoint[],
  pointerType: PointerType,
  width: number,
  color: string,
  _reason: StrokeEndReason,
): RawStroke | null {
  if (points.length === 0) return null;
  return {
    pointerType,
    width,
    color,
    points: points.map((point) => ({ ...point })),
  };
}

export function getGraphemeSegments(value: string): string[] {
  const Segmenter = (
    Intl as unknown as {
      Segmenter?: new (
        locales?: string | string[],
        options?: { granularity: "grapheme" },
      ) => { segment: (input: string) => Iterable<{ segment: string }> };
    }
  ).Segmenter;

  if (Segmenter) {
    const segmenter = new Segmenter("th", { granularity: "grapheme" });
    return Array.from(segmenter.segment(value), (item) => item.segment);
  }

  const segments: string[] = [];
  for (const character of Array.from(value)) {
    if (/^\p{M}$/u.test(character) && segments.length > 0) {
      segments[segments.length - 1] += character;
    } else {
      segments.push(character);
    }
  }
  return segments;
}

export function getSingleGrapheme(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const segments = getGraphemeSegments(trimmed);
  return segments.length === 1 ? segments[0] : null;
}

export function formatCodePoint(value: string): string {
  return Array.from(value)
    .map((character) => {
      const codePoint = character.codePointAt(0);
      return codePoint === undefined
        ? ""
        : "U+" + codePoint.toString(16).toUpperCase().padStart(4, "0");
    })
    .filter(Boolean)
    .join("+");
}

export function classifyGlyph(value: string): {
  script: GlyphScript;
  category: GlyphCategory;
} {
  const firstCharacter = Array.from(value)[0] ?? "";
  const codePoint = firstCharacter.codePointAt(0) ?? 0;
  const isThai = codePoint >= 0x0e00 && codePoint <= 0x0e7f;
  const script: GlyphScript = isThai
    ? "thai"
    : /^[A-Za-z]$/u.test(firstCharacter)
      ? "latin"
      : "common";

  let category: GlyphCategory = "symbol";
  if (/^\p{N}$/u.test(firstCharacter)) {
    category = "digit";
  } else if (/^\p{P}$/u.test(firstCharacter)) {
    category = "punctuation";
  } else if (isThai && codePoint >= 0x0e48 && codePoint <= 0x0e4b) {
    category = "tone";
  } else if (
    isThai &&
    ((codePoint >= 0x0e30 && codePoint <= 0x0e3a) ||
      (codePoint >= 0x0e40 && codePoint <= 0x0e47) ||
      codePoint === 0x0e4d)
  ) {
    category = "vowel";
  } else if (isThai && codePoint >= 0x0e01 && codePoint <= 0x0e2e) {
    category = "consonant";
  } else if (/^\p{L}$/u.test(firstCharacter)) {
    category = "consonant";
  }

  return { script, category };
}

export function calculateBoundingBox(strokes: RawStroke[]): BoundingBox {
  const points = strokes.flatMap((stroke) => stroke.points);
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const right = Math.max(...xs);
  const bottom = Math.max(...ys);

  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function createRawChecksum(strokes: RawStroke[]): string {
  const input = JSON.stringify(strokes);
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return "fnv1a32:" + (hash >>> 0).toString(16).padStart(8, "0");
}
