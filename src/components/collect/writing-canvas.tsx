"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { PointerType, RawStroke, StrokePoint } from "../../modules/glyphs/glyph-types";
import {
  createNormalizedPoint,
  finalizeStroke,
  normalizePointerType,
  type StrokeEndReason,
} from "../../modules/capture/stroke-recorder";

type CanvasSize = { width: number; height: number; pixelRatio: number };

type WritingCanvasProps = Readonly<{
  strokes: RawStroke[];
  penWidth: number;
  penColor: string;
  onStrokeComplete: (stroke: RawStroke) => void;
  onCanvasSizeChange: (width: number, height: number) => void;
}>;

type ActiveStroke = {
  pointerId: number;
  pointerType: PointerType;
  points: StrokePoint[];
  width: number;
  color: string;
};

function drawStroke(
  context: CanvasRenderingContext2D,
  stroke: RawStroke,
  width: number,
  height: number,
) {
  if (stroke.points.length === 0) return;

  context.beginPath();
  context.strokeStyle = stroke.color;
  context.fillStyle = stroke.color;
  context.lineWidth = stroke.width;
  context.lineCap = "round";
  context.lineJoin = "round";

  const first = stroke.points[0];
  const firstX = first.x * width;
  const firstY = first.y * height;

  if (stroke.points.length === 1) {
    context.arc(firstX, firstY, Math.max(1, stroke.width / 2), 0, Math.PI * 2);
    context.fill();
    return;
  }

  context.moveTo(firstX, firstY);
  for (let index = 1; index < stroke.points.length; index += 1) {
    const point = stroke.points[index];
    context.lineTo(point.x * width, point.y * height);
  }
  context.stroke();
}

function drawSegment(
  canvas: HTMLCanvasElement,
  previous: StrokePoint,
  next: StrokePoint,
  width: number,
  color: string,
) {
  const rect = canvas.getBoundingClientRect();
  const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
  const context = canvas.getContext("2d");
  if (!context || rect.width <= 0 || rect.height <= 0) return;

  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.beginPath();
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.moveTo(previous.x * rect.width, previous.y * rect.height);
  context.lineTo(next.x * rect.width, next.y * rect.height);
  context.stroke();
}

export function WritingCanvas({
  onCanvasSizeChange,
  onStrokeComplete,
  penColor,
  penWidth,
  strokes,
}: WritingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<ActiveStroke | null>(null);
  const captureStartedAtRef = useRef<number | null>(null);
  const [canvasSize, setCanvasSize] = useState<CanvasSize>({
    width: 0,
    height: 0,
    pixelRatio: 1,
  });
  const [liveRevision, setLiveRevision] = useState(0);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const width = rect.width || canvasSize.width;
    const height = rect.height || canvasSize.height;
    const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
    const context = canvas.getContext("2d");
    if (!context || width <= 0 || height <= 0) return;

    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    strokes.forEach((stroke) => drawStroke(context, stroke, width, height));

    const active = activeStrokeRef.current;
    if (active) {
      drawStroke(
        context,
        {
          pointerType: active.pointerType,
          width: active.width,
          color: active.color,
          points: active.points,
        },
        width,
        height,
      );
    }
  }, [canvasSize.height, canvasSize.width, strokes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
      const backingWidth = Math.round(rect.width * pixelRatio);
      const backingHeight = Math.round(rect.height * pixelRatio);
      if (canvas.width !== backingWidth) canvas.width = backingWidth;
      if (canvas.height !== backingHeight) canvas.height = backingHeight;

      setCanvasSize((current) => {
        if (
          current.width === rect.width &&
          current.height === rect.height &&
          current.pixelRatio === pixelRatio
        ) {
          return current;
        }
        return { width: rect.width, height: rect.height, pixelRatio };
      });
      onCanvasSizeChange(Math.round(rect.width), Math.round(rect.height));
    };

    updateSize();
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateSize);
      observer.observe(canvas);
    }

    window.addEventListener("resize", updateSize);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateSize);
    };
  }, [onCanvasSizeChange]);

  useEffect(() => {
    redraw();
  }, [redraw, canvasSize, liveRevision]);

  const appendEventPoint = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const active = activeStrokeRef.current;
    const canvas = canvasRef.current;
    if (!active || !canvas || active.pointerId !== event.pointerId) return null;

    const rect = canvas.getBoundingClientRect();
    const point = createNormalizedPoint(
      {
        clientX: event.clientX,
        clientY: event.clientY,
        elapsedTime:
          captureStartedAtRef.current === null
            ? 0
            : performance.now() - captureStartedAtRef.current,
        pointerType: event.pointerType,
        pressure: event.pressure,
        tiltX: event.tiltX,
        tiltY: event.tiltY,
        twist: event.twist,
      },
      rect,
    );

    const previous = active.points[active.points.length - 1];
    active.points.push(point);
    if (previous) drawSegment(canvas, previous, point, active.width, active.color);
    return point;
  };

  const finishActiveStroke = (
    pointerId: number,
    reason: StrokeEndReason,
    canvas?: HTMLCanvasElement,
    releaseCapture = false,
  ) => {
    const active = activeStrokeRef.current;
    if (!active || active.pointerId !== pointerId) return;

    activeStrokeRef.current = null;
    if (releaseCapture && canvas) {
      try {
        if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
      } catch {
        // The browser may already have released capture during pointer cancellation.
      }
    }

    const stroke = finalizeStroke(
      active.points,
      active.pointerType,
      active.width,
      active.color,
      reason,
    );
    if (stroke) onStrokeComplete(stroke);
    setLiveRevision((current) => current + 1);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (activeStrokeRef.current || !event.isPrimary) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    event.preventDefault();
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (captureStartedAtRef.current === null) {
      captureStartedAtRef.current = performance.now();
    }

    const point = createNormalizedPoint(
      {
        clientX: event.clientX,
        clientY: event.clientY,
        elapsedTime: performance.now() - captureStartedAtRef.current,
        pointerType: event.pointerType,
        pressure: event.pressure,
        tiltX: event.tiltX,
        tiltY: event.tiltY,
        twist: event.twist,
      },
      rect,
    );

    activeStrokeRef.current = {
      pointerId: event.pointerId,
      pointerType: normalizePointerType(event.pointerType),
      points: [point],
      width: penWidth,
      color: penColor,
    };

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Drawing still works on browsers that do not implement pointer capture.
    }
    redraw();
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current || activeStrokeRef.current.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    appendEventPoint(event);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    appendEventPoint(event);
    finishActiveStroke(event.pointerId, "pointerup", event.currentTarget, true);
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    finishActiveStroke(event.pointerId, "pointercancel", event.currentTarget);
  };

  const handleLostPointerCapture = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    finishActiveStroke(event.pointerId, "lostpointercapture");
  };

  return (
    <canvas
      aria-label="Writing canvas. Draw a character using a stylus, touch, or mouse."
      className="writing-canvas"
      onContextMenu={(event) => event.preventDefault()}
      onLostPointerCapture={handleLostPointerCapture}
      onPointerCancel={handlePointerCancel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      ref={canvasRef}
      role="img"
    />
  );
}
