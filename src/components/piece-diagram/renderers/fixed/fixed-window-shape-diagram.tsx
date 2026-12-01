"use client";

import React, { useId, useLayoutEffect, useState } from "react";
import { halfEyebrowHeightError } from "@/lib/half-eyebrow";
import { pieceFormMessage } from "@/lib/piece-form-language";
import { DIMENSION_COLOR, dimensionMetrics, expandedViewBox } from "../dimension-style";
import {
  DIMENSION_LABEL_BELOW_LINE_PX,
  DIMENSION_SCREEN_FONT_SIZE_PX,
  DimensionText,
  VERTICAL_DIMENSION_RESERVE_PX,
  VerticalDimensionText,
} from "../dimension-text";
import type { ResolvedMuntin } from "../muntin-layer";
import { FixedWindowArtwork } from "./fixed-window-artwork";

type Side = "LEFT" | "RIGHT";
type Axis = "W" | "H" | "H1" | "H2";
type Sample = readonly [label: string, width: number, height: number, primarySide: Side, secondaryHeight?: number];

const samples = {
  CIRCLE: ["Circle", 48, 48, "LEFT"],
  EYEBROW: ["Eyebrow", 60, 40, "LEFT", 24],
  FAN: ["Fan", 60, 36, "LEFT"],
  HALF_CIRCLE: ["Half Circle", 60, 30, "LEFT"],
  HALF_EYEBROW_LEFT: ["Half Eyebrow (Left)", 48, 36, "LEFT", 60],
  HALF_EYEBROW_RIGHT: ["Half Eyebrow (Right)", 48, 36, "RIGHT", 60],
  HALF_FAN_LEFT: ["Half Fan (Left)", 48, 60, "LEFT"],
  HALF_FAN_RIGHT: ["Half Fan (Right)", 48, 60, "RIGHT"],
  HALF_TOMBSTONE_LEFT: ["Half Tombstone (Left)", 48, 60, "LEFT"],
  HALF_TOMBSTONE_RIGHT: ["Half Tombstone (Right)", 48, 60, "RIGHT"],
  HEXAGON_SYMMETRIC: ["Hexagon (Symmetric)", 48, 42, "LEFT"],
  OCTAGON_SYMMETRIC: ["Octagon (Symmetric)", 48, 48, "LEFT"],
  PENTAGON_SYMMETRIC: ["Pentagon (Symmetric)", 40, 50, "RIGHT", 40],
  PICTURE_WINDOW: ["Picture Window (O)", 48, 60, "LEFT"],
  QUARTER_CIRCLE: ["Quarter Circle", 48, 48, "LEFT"],
  TOMBSTONE: ["Tombstone", 48, 60, "LEFT"],
  TRAPEZOID_LEFT: ["Trapezoid (Left)", 48, 60, "LEFT", 36],
  TRAPEZOID_RIGHT: ["Trapezoid (Right)", 48, 60, "RIGHT", 36],
  TRIANGLE_90_LEFT: ["Triangle 90 (Left)", 48, 60, "LEFT"],
  TRIANGLE_90_RIGHT: ["Triangle 90 (Right)", 48, 60, "RIGHT"],
} as const satisfies Record<string, Sample>;

export type FixedWindowShape = keyof typeof samples;
export const FIXED_WINDOW_SHAPE_KEYS = Object.keys(samples) as FixedWindowShape[];
export type FixedWindowDimension = number | string;
export type FixedWindowMultiHeightShape = {
  [K in FixedWindowShape]: (typeof samples)[K]["length"] extends 5 ? K : never;
}[FixedWindowShape];
export type FixedWindowSingleHeightShape = Exclude<FixedWindowShape, FixedWindowMultiHeightShape>;

export function getFixedWindowShapeSpec(shape: FixedWindowShape) {
  const sample: Sample = samples[shape];
  if (!sample) throw new Error(`Unsupported Fixed Window shape: ${shape}`);
  const [displayName, width, height, primarySide, secondaryHeight] = sample;
  const requiresSecondaryHeight = secondaryHeight !== undefined;
  return {
    shapeKey: shape, displayName, primarySide, requiresSecondaryHeight,
    sampleDimensionsInches: { width, height, ...(requiresSecondaryHeight ? { secondaryHeight } : {}) },
  };
}

export type FixedWindowShapeDiagramProps = {
  locale?: "en" | "es";
  width: FixedWindowDimension;
  height: FixedWindowDimension;
  seriesCode?: string;
  panelCount?: number;
  frameColorHex?: string;
  glassTintHex?: string | null;
  hasCoating?: boolean;
  hasPrivacy?: boolean;
  muntin?: ResolvedMuntin | null;
  showDimensions?: boolean;
  idNamespace?: string;
  className?: string;
} & (
  | { shape: FixedWindowMultiHeightShape; secondaryHeight: FixedWindowDimension }
  | { shape: FixedWindowSingleHeightShape; secondaryHeight?: never }
);

export const DEFAULT_FIXED_FRAME_COLOR = "#FFFFFF";

// The physical faces (inches) determine valid openings. The artwork uses
// representative widths in CSS pixels, including deeper rails where specified.
const seriesProfiles: Readonly<Record<string, {
  face: number; verticalFace: number; drawingFacePx: number; drawingRailPx?: number;
}>> = {
  "70":  { face: 1.4375, verticalFace: 1.4375, drawingFacePx: 10 }, // FL32389.1
  "300": { face: 1.8125, verticalFace: 1.8125, drawingFacePx: 14 }, // FL32389.3 R6, sheet 1.
  "350": { face: 1.8125, verticalFace: 1.8125, drawingFacePx: 14 }, // ECO LMI specimen FTL-9404, FL32389.5.
  "375": { face: 1.16, verticalFace: 2.445 / 2, drawingFacePx: 11, drawingRailPx: 11.6 }, // FL47215.1, sheet 102.
  "620": { face: 2.25, verticalFace: 5.5, drawingFacePx: 16, drawingRailPx: 20 }, // FL32389.10, standard head and sill E604.
};

// Unidentified legacy pieces retain the lateral face of the original 48″ Picture Window sample.
const referenceFace = ((341 * 1254 / 2048 - 161) / (867 - 161)) * 48;
const referenceProfile = { face: referenceFace, verticalFace: referenceFace, drawingFacePx: 14 };

function useFixedDrawingScale(viewBox: string, longestSide: number) {
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  const [unitsPerPixel, setUnitsPerPixel] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!svg) return;
    const measure = () => {
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      // xMidYMid meet gives both axes the same scale.
      const scale = Math.hypot(matrix.a, matrix.b);
      if (Number.isFinite(scale) && scale > 0) setUnitsPerPixel(1 / scale);
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [svg, viewBox]);
  // Server markup previews the unit with its longest side at 180 CSS pixels.
  return { svgRef: setSvg, unitsPerPixel: unitsPerPixel ?? longestSide / 180 };
}

interface DimensionGeometry {
  axis: Axis;
  side?: Side;
  tipStart: [number, number];
  tipEnd: [number, number];
}

export function normalizeHexColor(input: unknown, propName = "indicatorColor"): string {
  if (typeof input !== "string") {
    throw new Error(`${propName} must be a hexadecimal color string`);
  }
  const value = input.trim();
  const short = value.match(/^#([0-9a-fA-F]{3})$/);
  if (short) {
    return `#${short[1]!
      .split("")
      .map((character) => `${character}${character}`)
      .join("")}`.toUpperCase();
  }
  const full = value.match(/^#([0-9a-fA-F]{6})$/);
  if (!full) {
    throw new Error(`${propName} must use #RGB or #RRGGBB hexadecimal format`);
  }
  return `#${full[1]!.toUpperCase()}`;
}

function parsePositiveDimension(
  value: FixedWindowDimension,
  propName: "width" | "height" | "secondaryHeight",
): number {
  if (typeof value === "number") {
    if (Number.isFinite(value) && value > 0) return value;
    throw new Error(`${propName} must be a positive finite number`);
  }
  if (typeof value !== "string") {
    throw new Error(`${propName} must be a number or dimension string`);
  }
  const normalized = value
    .trim()
    .replace(/[\u2033\u201d"]/g, "")
    .replace(/\s+/g, " ");
  const decimal = normalized.match(/^\d+(?:\.\d+)?$/);
  if (decimal) {
    const parsed = Number(normalized);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const fraction = normalized.match(/^(?:(\d+)(?:\s+|-))?(\d+)\/(\d+)$/);
  if (fraction) {
    const whole = fraction[1] ? Number(fraction[1]) : 0;
    const numerator = Number(fraction[2]);
    const denominator = Number(fraction[3]);
    if (denominator > 0 && numerator < denominator) {
      const parsed = whole + numerator / denominator;
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  throw new Error(
    `${propName} must be positive, for example 48, 48.5, or "48 1/2"`,
  );
}

function greatestCommonDivisor(a: number, b: number): number {
  let left = Math.abs(a);
  let right = Math.abs(b);
  while (right !== 0) {
    const remainder = left % right;
    left = right;
    right = remainder;
  }
  return left || 1;
}

function formatDimension(value: number): string {
  const sixteenths = Math.round(value * 16);
  if (Math.abs(value - sixteenths / 16) > 1e-7) {
    return `${Number(value.toFixed(4))}\"`;
  }
  const whole = Math.floor(sixteenths / 16);
  const remainder = sixteenths % 16;
  if (remainder === 0) return `${whole}\"`;
  const divisor = greatestCommonDivisor(remainder, 16);
  const numerator = remainder / divisor;
  const denominator = 16 / divisor;
  return whole > 0 ? `${whole} ${numerator}/${denominator}\"` : `${numerator}/${denominator}\"`;
}

function dimensionLabel(
  axis: Axis,
  width: number,
  height: number,
  secondaryHeight: number | null,
): string {
  if (axis === "W") return `W. ${formatDimension(width)}`;
  if (axis === "H") return `H. ${formatDimension(height)}`;
  if (axis === "H1") return `H1. ${formatDimension(height)}`;
  if (secondaryHeight === null) {
    throw new Error("secondaryHeight is required for H2");
  }
  return `H2. ${formatDimension(secondaryHeight)}`;
}

function HorizontalDimension({
  geometry,
  label,
  metrics,
}: {
  geometry: DimensionGeometry;
  label: string;
  metrics: ReturnType<typeof dimensionMetrics>;
}) {
  const [x0, y] = geometry.tipStart;
  const [x1] = geometry.tipEnd;
  return (
    <g data-axis={geometry.axis}>
      <line
        x1={x0}
        y1={y}
        x2={x1}
        y2={y}
        stroke={DIMENSION_COLOR}
        strokeWidth={metrics.strokeWidth}
      />
      <polygon
        points={`${x0},${y} ${x0 + metrics.terminalLength},${y - metrics.terminalHalfWidth} ${x0 + metrics.terminalLength},${y + metrics.terminalHalfWidth}`}
        fill={DIMENSION_COLOR}
      />
      <polygon
        points={`${x1},${y} ${x1 - metrics.terminalLength},${y - metrics.terminalHalfWidth} ${x1 - metrics.terminalLength},${y + metrics.terminalHalfWidth}`}
        fill={DIMENSION_COLOR}
      />
      <DimensionText
        x={(x0 + x1) / 2}
        y={y}
        textAnchor="middle"
        fallbackFontSize={metrics.fontSize}
        screenOffsetYPx={DIMENSION_LABEL_BELOW_LINE_PX}
      >
        {label}
      </DimensionText>
    </g>
  );
}

function VerticalDimension({
  geometry,
  label,
  metrics,
}: {
  geometry: DimensionGeometry;
  label: string;
  metrics: ReturnType<typeof dimensionMetrics>;
}) {
  const [x, y0] = geometry.tipStart;
  const [, y1] = geometry.tipEnd;
  const middle = (y0 + y1) / 2;
  const isLeft = geometry.side === "LEFT";
  return (
    <g data-axis={geometry.axis} data-side={geometry.side}>
      <line
        x1={x}
        y1={y0}
        x2={x}
        y2={y1}
        stroke={DIMENSION_COLOR}
        strokeWidth={metrics.strokeWidth}
      />
      <polygon
        points={`${x},${y0} ${x - metrics.terminalHalfWidth},${y0 + metrics.terminalLength} ${x + metrics.terminalHalfWidth},${y0 + metrics.terminalLength}`}
        fill={DIMENSION_COLOR}
      />
      <polygon
        points={`${x},${y1} ${x - metrics.terminalHalfWidth},${y1 - metrics.terminalLength} ${x + metrics.terminalHalfWidth},${y1 - metrics.terminalLength}`}
        fill={DIMENSION_COLOR}
      />
      <VerticalDimensionText
        x={x}
        y={middle}
        side={isLeft ? "left" : "right"}
        fallbackFontSize={metrics.fontSize}
      >
        {label}
      </VerticalDimensionText>
    </g>
  );
}

function dimensionLines(width: number, height: number, secondaryHeight: number | null, primarySide: Side) {
  const top = Math.max(height, secondaryHeight ?? 0);
  const gap = Math.max(width, top) * 0.08;
  const result: DimensionGeometry[] = [{
    axis: "W", tipStart: [0, top + gap], tipEnd: [width, top + gap],
  }];
  function vertical(axis: Axis, side: Side, length: number) {
    const x = side === "LEFT" ? -gap : width + gap;
    result.push({ axis, side, tipStart: [x, top - length], tipEnd: [x, top] });
  }
  vertical(secondaryHeight === null ? "H" : "H1", primarySide, height);
  if (secondaryHeight !== null) vertical("H2", primarySide === "LEFT" ? "RIGHT" : "LEFT", secondaryHeight);
  return result;
}

export function FixedWindowShapeDiagram(props: FixedWindowShapeDiagramProps) {
  const generatedId = useId();
  const spec = getFixedWindowShapeSpec(props.shape);
  const width = parsePositiveDimension(props.width, "width");
  const height = parsePositiveDimension(props.height, "height");
  const secondaryHeight = props.secondaryHeight === undefined ? null
    : parsePositiveDimension(props.secondaryHeight, "secondaryHeight");
  if (spec.requiresSecondaryHeight !== (secondaryHeight !== null)) {
    throw new Error(`Invalid secondaryHeight for ${props.shape}`);
  }
  const frameColorHex = normalizeHexColor(props.frameColorHex ?? DEFAULT_FIXED_FRAME_COLOR, "frameColorHex");
  const profile = seriesProfiles[props.seriesCode ?? ""] ?? referenceProfile;
  const picture = props.shape === "PICTURE_WINDOW";
  const count = picture ? props.panelCount ?? 1 : 1;
  const panelWidth = width / count;
  const outerHeight = Math.max(height, secondaryHeight ?? 0);
  const dimensions = props.showDimensions === false ? [] : dimensionLines(width, height, secondaryHeight, spec.primarySide);
  const size = Math.max(width, outerHeight);
  const metrics = dimensionMetrics(size);
  const pad = size * 0.012;
  const gap = size * 0.08;
  const left = dimensions.some(line => line.side === "LEFT");
  const right = dimensions.some(line => line.side === "RIGHT");
  const viewBox = expandedViewBox({ x: 0, y: 0, width, height: outerHeight }, {
    left: pad + (left ? gap : 0), right: pad + (right ? gap : 0),
    top: pad, bottom: pad + (dimensions.length ? gap : 0),
  });
  const { svgRef, unitsPerPixel } = useFixedDrawingScale(viewBox, size);

  const heightError = secondaryHeight === null ? null : halfEyebrowHeightError(
    props.shape,
    spec.primarySide === "LEFT" ? height : secondaryHeight,
    spec.primarySide === "RIGHT" ? height : secondaryHeight,
  );
  if (heightError) {
    return <div className={props.className} data-diagram-state="unavailable">
      {pieceFormMessage(props.locale ?? "en", heightError)}
    </div>;
  }

  // Legacy quotes can contain a leg taller than the crown of a symmetric arch.
  // Preserve the quote but do not present an invented outline for that input.
  if (props.shape === "EYEBROW" && secondaryHeight !== null && secondaryHeight > height) {
    return <div className={props.className} data-diagram-state="unavailable">
      {props.locale === "es"
        ? "La altura lateral supera la altura de la corona. Revisa las medidas para ver el arco."
        : "The leg height exceeds the crown height. Check the dimensions to preview the arch."}
    </div>;
  }
  if (!Number.isSafeInteger(count) || count < 1 || panelWidth <= profile.face * 2 ||
      outerHeight <= profile.verticalFace * 2 ||
      (props.shape === "PENTAGON_SYMMETRIC" && secondaryHeight !== null && secondaryHeight >= height)) {
    return <div className={props.className} data-diagram-state="unavailable">
      {props.locale === "es" ? "Completa los datos de la pieza para ver la vista previa." : "Complete the piece details to see the preview."}
    </div>;
  }

  const sharedGrid = props.muntin?.panels[0];
  const muntin = props.panelCount === undefined ? props.muntin :
    sharedGrid && props.muntin?.panels.every(panel =>
      panel.horizontalLites === sharedGrid.horizontalLites && panel.verticalLites === sharedGrid.verticalLites)
      ? { ...props.muntin, panels: [{ ...sharedGrid, panelIndex: 1, panelCode: "O", panelLabel: "Center" }] }
      : null;
  const id = (props.idNamespace ?? `ae-fixed-${generatedId}`).replace(/[^A-Za-z0-9_-]/g, "");
  const panelLabel = props.panelCount === undefined ? "" :
    props.locale === "es" ? `${count} paneles iguales, ` : `${count} equal panels, `;
  const label = props.locale === "es"
    ? `Ventana fija ${spec.displayName}, ${panelLabel}ancho ${formatDimension(width)}, altura ${formatDimension(height)}${secondaryHeight === null ? "" : `, altura secundaria ${formatDimension(secondaryHeight)}`}`
    : `Fixed Window ${spec.displayName}, ${panelLabel}width ${formatDimension(width)}, height ${formatDimension(height)}${secondaryHeight === null ? "" : `, secondary height ${formatDimension(secondaryHeight)}`}`;

  return <svg ref={svgRef} className={props.className} style={{
    boxSizing: "border-box",
    paddingLeft: left ? VERTICAL_DIMENSION_RESERVE_PX : undefined,
    paddingRight: right ? VERTICAL_DIMENSION_RESERVE_PX : undefined,
    paddingBottom: dimensions.length ? DIMENSION_LABEL_BELOW_LINE_PX + DIMENSION_SCREEN_FONT_SIZE_PX * 0.3 + 2 : undefined,
  }}
    viewBox={viewBox} preserveAspectRatio="xMidYMid meet" overflow="visible"
    xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby={`${id}-title`}
    data-ae-family="FIXED_WINDOW_SHAPES" data-view="EXTERIOR" data-shape={props.shape}
    data-series={props.seriesCode} data-frame-color={frameColorHex} data-screen-rendered="false">
    <title id={`${id}-title`}>{label}</title>
    <g data-part={picture ? "picture-window-opening" : undefined}
      data-panel-count={count} data-width={width} data-height={outerHeight}>
      {Array.from({ length: count }, (_, index) =>
        <g key={index} data-part={picture ? "picture-window-panel" : undefined}
          data-panel-index={index + 1} data-width={panelWidth} data-height={outerHeight}
          transform={`translate(${index * panelWidth} 0)`}>
          <FixedWindowArtwork shape={props.shape} width={panelWidth} height={height}
            secondaryHeight={secondaryHeight} frameFacePx={profile.drawingFacePx}
            railFacePx={profile.drawingRailPx ?? profile.drawingFacePx}
            unitsPerPixel={unitsPerPixel} frameColorHex={frameColorHex}
            glassTintHex={props.glassTintHex} hasCoating={props.hasCoating} hasPrivacy={props.hasPrivacy}
            muntin={muntin} idPrefix={`${id}-panel-${index + 1}`} />
        </g>)}
    </g>
    {dimensions.map(geometry => {
      const label = dimensionLabel(geometry.axis, width, height, secondaryHeight);
      const Dimension = geometry.axis === "W" ? HorizontalDimension : VerticalDimension;
      return <Dimension key={geometry.axis} geometry={geometry} label={label} metrics={metrics} />;
    })}
  </svg>;
}
