// Authentic Evolution Casement Window C145 runtime integration.
// Exterior view, closed state, outswing, with dynamic dimensions and finishes.
import React, { useId } from "react";

import { CatalogFrameFilter } from "../catalog-frame-filter";
import {
  CatalogGlassPanes,
  GlassAppearanceLayer,
  type GlassOverlayRect,
} from "../glass-appearance";
import {
  DIMENSION_COLOR,
  dimensionMetrics,
  expandedViewBox,
} from "../dimension-style";
import {
  DIMENSION_LABEL_BELOW_LINE_PX,
  DIMENSION_SCREEN_FONT_SIZE_PX,
  DimensionText,
  VERTICAL_DIMENSION_RESERVE_PX,
  VerticalDimensionText,
} from "../dimension-text";
import { MuntinLayer, type ResolvedMuntin } from "../muntin-layer";
import { CasementVectorFrame, casementFrameGeometry } from "./casement-vector-frame";

export const CASEMENT_WINDOW_CONFIGURATIONS = ["XL", "XR", "XP"] as const;
export type CasementWindowConfiguration =
  (typeof CASEMENT_WINDOW_CONFIGURATIONS)[number];
export type CasementWindowDimension = number | string;

export interface CasementWindowDiagramProps {
  locale?: "en" | "es";
  configuration: CasementWindowConfiguration;
  width: CasementWindowDimension;
  height: CasementWindowDimension;
  // Casement screens are interior and are intentionally never drawn in this
  // exterior-view renderer. The selection remains available to the form.
  screenEnabled: boolean;
  movementIndicatorColor?: string;
  frameColorHex?: string;
  glassTintHex?: string | null;
  hasCoating?: boolean;
  hasPrivacy?: boolean;
  muntin?: ResolvedMuntin | null;
  showDimensions?: boolean;
  assetBasePath?: string;
  idNamespace?: string;
  className?: string;
}

export type CasementFixedWindowConfiguration = "O";

export interface CasementFixedWindowDiagramProps {
  locale?: "en" | "es";
  configuration: CasementFixedWindowConfiguration;
  width: CasementWindowDimension;
  height: CasementWindowDimension;
  frameColorHex?: string;
  glassTintHex?: string | null;
  hasCoating?: boolean;
  hasPrivacy?: boolean;
  muntin?: ResolvedMuntin | null;
  showDimensions?: boolean;
  assetBasePath?: string;
  idNamespace?: string;
  className?: string;
}

type Rect = GlassOverlayRect;

const RELEASE = "C145_FINAL";
const VIEWBOX = { width: 2048, height: 2048 } as const;
const DIMENSIONS = dimensionMetrics(VIEWBOX.width);
const FIXED_RELEASE = "C145_FINAL";
const FIXED_ASSET_FILENAME =
  "01_Casement-Fixed-Window_O_White_Clear-Clear-PVB-White_C145_GLASS_VISIBLE_FINAL.png";
export const DEFAULT_CASEMENT_FRAME_COLOR = "#FFFFFF";
export const DEFAULT_CASEMENT_INDICATOR_COLOR = "#C6020C";

const PRODUCT_REGION = {
  x: 300,
  y: 190,
  width: 1200,
  height: 1480,
} as const;

const SOURCE = {
  width: 1254,
  height: 1254,
  frame: { x: 161, y: 80, width: 706, height: 1032 },
  // C145 documents this safe glass reveal inside the unchanged gasket.
  glass: { x: 244, y: 164, width: 542, height: 865 },
} as const;

const XR_ASSET_FILENAME =
  "02_Casement-Window_XR_Outswing_White_Clear-Clear-PVB-White_C145_STRUCTURAL_GLASS_VISIBLE_FINAL.png";

const CASEMENT_OPERATION = {
  XL: { hinge: "LEFT", hingeEs: "izquierda", arrow: "LEFT" },
  XR: { hinge: "RIGHT", hingeEs: "derecha", arrow: "RIGHT" },
  XP: { hinge: "TOP", hingeEs: "superior", arrow: "UP" },
} as const;

function parsePositiveDimension(
  value: CasementWindowDimension,
  name: "width" | "height",
): number {
  if (typeof value === "number") {
    if (Number.isFinite(value) && value > 0) return value;
    throw new Error(`${name} must be a positive finite number`);
  }

  if (typeof value !== "string") {
    throw new Error(`${name} must be a number or dimension string`);
  }

  const normalized = value
    .trim()
    .replace(/[\u2033\u201d"]/g, "")
    .replace(/\s+/g, " ");

  if (/^\d+(?:\.\d+)?$/.test(normalized)) {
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
    `${name} must be positive, for example 42, 42.5, or "42 1/2"`,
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
    return Number(value.toFixed(4)).toString();
  }

  const whole = Math.floor(sixteenths / 16);
  const remainder = sixteenths % 16;
  if (remainder === 0) return String(whole);
  const divisor = greatestCommonDivisor(remainder, 16);
  const fraction = `${remainder / divisor}/${16 / divisor}`;
  return whole > 0 ? `${whole} ${fraction}` : fraction;
}

function normalizeHexColor(value: unknown, name: string): string {
  if (typeof value !== "string") {
    throw new Error(`${name} must be a hexadecimal color string`);
  }

  const normalized = value.trim();
  const short = normalized.match(/^#([0-9A-Fa-f]{3})$/);
  if (short) {
    return `#${short[1]!
      .split("")
      .map((character) => `${character}${character}`)
      .join("")}`.toUpperCase();
  }

  const full = normalized.match(/^#([0-9A-Fa-f]{6})$/);
  if (!full) throw new Error(`${name} must use #RGB or #RRGGBB`);
  return `#${full[1]!.toUpperCase()}`;
}

function safeId(value: string): string {
  const normalized = value.replace(/[^A-Za-z0-9_-]/g, "");
  return normalized || "ae-casement";
}

function mapSourceRect(source: Rect, targetFrame: Rect): Rect {
  return {
    x:
      targetFrame.x +
      ((source.x - SOURCE.frame.x) / SOURCE.frame.width) * targetFrame.width,
    y:
      targetFrame.y +
      ((source.y - SOURCE.frame.y) / SOURCE.frame.height) *
        targetFrame.height,
    width: (source.width / SOURCE.frame.width) * targetFrame.width,
    height: (source.height / SOURCE.frame.height) * targetFrame.height,
  };
}

function customAssetHref(basePath: string | undefined, filename: string) {
  return basePath === undefined ? undefined : `${basePath.replace(/\/+$/, "")}/${filename}`;
}

function StructuralBase({ href, geometry, idPrefix, frameColor }: {
  href?: string; geometry: ReturnType<typeof casementFrameGeometry>; idPrefix: string; frameColor: string;
}) {
  if (href === undefined) return <CasementVectorFrame geometry={geometry} frameColor={frameColor} idPrefix={idPrefix} />;
  const { frame } = geometry;
  const finishId = `${idPrefix}-frame`;
  return (
    <svg
      x={frame.x}
      y={frame.y}
      width={frame.width}
      height={frame.height}
      viewBox={`${SOURCE.frame.x} ${SOURCE.frame.y} ${SOURCE.frame.width} ${SOURCE.frame.height}`}
      preserveAspectRatio="none"
      overflow="hidden"
      data-layer="STRUCTURAL_BASE"
    >
      <defs><CatalogFrameFilter id={finishId} frameColorHex={frameColor} /></defs>
      <image
        href={href}
        filter={`url(#${finishId})`}
        x={0}
        y={0}
        width={SOURCE.width}
        height={SOURCE.height}
        preserveAspectRatio="none"
      />
    </svg>
  );
}

function MovementIndicator({
  configuration,
  glass,
  color,
  clipId,
}: {
  configuration: CasementWindowConfiguration;
  glass: Rect;
  color: string;
  clipId: string;
}) {
  const centerX = glass.x + glass.width / 2;
  const centerY = glass.y + glass.height / 2;
  const indicatorScale = Math.max(
    0.65,
    Math.min(
      glass.width / SOURCE.glass.width,
      glass.height / SOURCE.glass.height,
    ),
  );
  const direction = CASEMENT_OPERATION[configuration].arrow;
  const vertical = direction === "UP";
  const axisCenter = vertical ? centerY : centerX;
  const axisLength = vertical ? glass.height : glass.width;
  const crossLength = vertical ? glass.width : glass.height;
  const scale = Math.min(indicatorScale, axisLength / 200, crossLength / 26);
  const sign = direction === "RIGHT" ? 1 : -1;
  const xHalfWidth = 6 * scale;
  const xHalfHeight = 9 * scale;
  const arrowStart = axisCenter + sign * 22 * scale;
  const arrowTip = axisCenter + sign * 98 * scale;
  const headLength = 18 * scale;
  const headHalfWidth = 12 * scale;
  const shaftEnd = arrowTip - sign * headLength * 0.72;
  const arrowBase = arrowTip - sign * headLength;
  const arrowPoints = vertical
    ? `${centerX},${arrowTip} ${centerX - headHalfWidth},${arrowBase} ${centerX + headHalfWidth},${arrowBase}`
    : `${arrowTip},${centerY} ${arrowBase},${centerY - headHalfWidth} ${arrowBase},${centerY + headHalfWidth}`;

  return (
    <g
      clipPath={`url(#${clipId})`}
      fill={color}
      stroke={color}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={0.86}
      data-layer="MOVEMENT_INDICATOR"
      data-arrow-direction={direction}
    >
      <line
        x1={centerX - xHalfWidth}
        y1={centerY - xHalfHeight}
        x2={centerX + xHalfWidth}
        y2={centerY + xHalfHeight}
        strokeWidth={3.4 * scale}
      />
      <line
        x1={centerX - xHalfWidth}
        y1={centerY + xHalfHeight}
        x2={centerX + xHalfWidth}
        y2={centerY - xHalfHeight}
        strokeWidth={3.4 * scale}
      />
      <line
        x1={vertical ? centerX : arrowStart}
        y1={vertical ? arrowStart : centerY}
        x2={vertical ? centerX : shaftEnd}
        y2={vertical ? shaftEnd : centerY}
        strokeWidth={6.2 * scale}
      />
      <polygon points={arrowPoints} stroke="none" />
    </g>
  );
}

function Dimensions({
  frame,
  width,
  height,
}: {
  frame: Rect;
  width: string;
  height: string;
}) {
  const bottomY = frame.y + frame.height + 105;
  const sideX = frame.x + frame.width + 105;
  const middleY = frame.y + frame.height / 2;
  const head = DIMENSIONS.terminalLength;
  const halfHead = DIMENSIONS.terminalHalfWidth;

  return (
    <g
      fill={DIMENSION_COLOR}
      stroke={DIMENSION_COLOR}
      data-layer="DIMENSIONS"
    >
      <path
        d={`M ${frame.x} ${bottomY} H ${frame.x + frame.width}`}
        fill="none"
        strokeWidth={DIMENSIONS.strokeWidth}
      />
      <path
        d={`M ${frame.x} ${bottomY} l ${head} -${halfHead} v ${halfHead * 2} z`}
        stroke="none"
      />
      <path
        d={`M ${frame.x + frame.width} ${bottomY} l -${head} -${halfHead} v ${halfHead * 2} z`}
        stroke="none"
      />
      <path
        d={`M ${sideX} ${frame.y} V ${frame.y + frame.height}`}
        fill="none"
        strokeWidth={DIMENSIONS.strokeWidth}
      />
      <path
        d={`M ${sideX} ${frame.y} l -${halfHead} ${head} h ${halfHead * 2} z`}
        stroke="none"
      />
      <path
        d={`M ${sideX} ${frame.y + frame.height} l -${halfHead} -${head} h ${halfHead * 2} z`}
        stroke="none"
      />
      <g stroke="none">
        <DimensionText
          x={frame.x + frame.width / 2}
          y={bottomY}
          textAnchor="middle"
          fallbackFontSize={DIMENSIONS.fontSize}
          screenOffsetYPx={DIMENSION_LABEL_BELOW_LINE_PX}
        >
          {`W. ${width}\"`}
        </DimensionText>
        <VerticalDimensionText
          x={sideX}
          y={middleY}
          fallbackFontSize={DIMENSIONS.fontSize}
        >
          {`H. ${height}\"`}
        </VerticalDimensionText>
      </g>
    </g>
  );
}

function casementViewBox(frame: Rect, showDimensions: boolean): string {
  const padding = DIMENSIONS.fontSize * 0.3;

  return expandedViewBox(
    frame,
    showDimensions
      ? {
          top: padding,
          right: 105 + padding,
          bottom: 105 + padding,
          left: padding,
        }
      : { top: padding, right: padding, bottom: padding, left: padding },
  );
}

export function CasementWindowDiagram(
  props: CasementWindowDiagramProps,
): React.ReactElement {
  if (!CASEMENT_WINDOW_CONFIGURATIONS.includes(props.configuration)) {
    throw new Error(
      `Casement Window configuration must be XL, XR or XP; received ${String(
        props.configuration,
      )}`,
    );
  }
  if (typeof props.screenEnabled !== "boolean") {
    throw new Error("screenEnabled must be an explicit boolean");
  }
  if (
    props.showDimensions !== undefined &&
    typeof props.showDimensions !== "boolean"
  ) {
    throw new Error("showDimensions must be boolean when provided");
  }

  const resolvedWidth = parsePositiveDimension(props.width, "width");
  const resolvedHeight = parsePositiveDimension(props.height, "height");
  const scale = Math.min(
    PRODUCT_REGION.width / resolvedWidth,
    PRODUCT_REGION.height / resolvedHeight,
  );
  const frame: Rect = {
    x:
      PRODUCT_REGION.x +
      (PRODUCT_REGION.width - resolvedWidth * scale) / 2,
    y:
      PRODUCT_REGION.y +
      (PRODUCT_REGION.height - resolvedHeight * scale) / 2,
    width: resolvedWidth * scale,
    height: resolvedHeight * scale,
  };
  const geometry = casementFrameGeometry(frame, scale, "operable");
  const assetHref = props.configuration === "XR" ? customAssetHref(props.assetBasePath, XR_ASSET_FILENAME) : undefined;
  const glass = assetHref === undefined ? geometry.glass : mapSourceRect(SOURCE.glass, frame);
  const frameColor = normalizeHexColor(
    props.frameColorHex ?? DEFAULT_CASEMENT_FRAME_COLOR,
    "frameColorHex",
  );
  const movementColor = normalizeHexColor(
    props.movementIndicatorColor ?? DEFAULT_CASEMENT_INDICATOR_COLOR,
    "movementIndicatorColor",
  );
  const generatedId = useId();
  const idPrefix = safeId(props.idNamespace ?? `ae-casement-${generatedId}`);
  const titleId = `${idPrefix}-title`;
  const glassClipId = `${idPrefix}-glass-clip`;
  const widthLabel = formatDimension(resolvedWidth);
  const heightLabel = formatDimension(resolvedHeight);
  const { hinge, hingeEs } = CASEMENT_OPERATION[props.configuration];
  const showDimensions = props.showDimensions ?? true;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="100%"
      height="100%"
      overflow="visible"
      viewBox={casementViewBox(frame, showDimensions)}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-labelledby={titleId}
      className={props.className}
      style={{
        boxSizing: "border-box",
        paddingRight: showDimensions ? VERTICAL_DIMENSION_RESERVE_PX : undefined,
        paddingBottom: showDimensions
          ? DIMENSION_LABEL_BELOW_LINE_PX + DIMENSION_SCREEN_FONT_SIZE_PX * 0.3 + 2
          : undefined,
      }}
      data-family="CASEMENT_WINDOW"
      data-release={RELEASE}
      data-configuration={props.configuration}
      data-hinge-side-exterior={hinge}
      data-swing="OUTSWING_ALWAYS"
      data-view="EXTERIOR"
      data-state="CLOSED"
      data-screen-enabled={props.screenEnabled ? "true" : "false"}
      data-screen-rendered="false"
      data-screen-location="INTERIOR"
      data-frame-color={frameColor}
    >
      <title id={titleId}>{props.locale === "es"
        ? `Casement Window ${props.configuration}, bisagra ${hingeEs} desde el exterior, ${widthLabel} pulgadas de ancho y ${heightLabel} de alto`
        : `Casement Window ${props.configuration}, exterior ${hinge.toLowerCase()} hinge, width ${widthLabel} inches, height ${heightLabel} inches`}</title>
      <defs>
        <clipPath id={glassClipId}>
          <rect {...glass} />
        </clipPath>
      </defs>
      <StructuralBase href={assetHref} geometry={geometry} idPrefix={idPrefix} frameColor={frameColor} />
      <CatalogGlassPanes id={`${idPrefix}-glass`} rects={[glass]} />
      <GlassAppearanceLayer
        rects={[glass]}
        glassTintHex={props.glassTintHex}
        hasCoating={props.hasCoating}
        hasPrivacy={props.hasPrivacy}
      />
      <MuntinLayer
        muntin={props.muntin}
        glassPanels={[{ panelIndex: 1, panelCode: "X", panelLabel: "Center", rect: glass }]}
        frameColorHex={frameColor}
        unitsPerInch={scale}
        idNamespace={idPrefix}
      />
      <MovementIndicator
        configuration={props.configuration}
        glass={glass}
        color={movementColor}
        clipId={glassClipId}
      />
      {showDimensions ? (
        <Dimensions frame={frame} width={widthLabel} height={heightLabel} />
      ) : null}
    </svg>
  );
}

export function CasementFixedWindowDiagram(
  props: CasementFixedWindowDiagramProps,
): React.ReactElement {
  if (props.configuration !== "O") {
    throw new Error(
      `Casement Fixed Window configuration must be O; received ${String(
        props.configuration,
      )}`,
    );
  }
  if (
    props.showDimensions !== undefined &&
    typeof props.showDimensions !== "boolean"
  ) {
    throw new Error("showDimensions must be boolean when provided");
  }

  const resolvedWidth = parsePositiveDimension(props.width, "width");
  const resolvedHeight = parsePositiveDimension(props.height, "height");
  const scale = Math.min(
    PRODUCT_REGION.width / resolvedWidth,
    PRODUCT_REGION.height / resolvedHeight,
  );
  const frame: Rect = {
    x:
      PRODUCT_REGION.x +
      (PRODUCT_REGION.width - resolvedWidth * scale) / 2,
    y:
      PRODUCT_REGION.y +
      (PRODUCT_REGION.height - resolvedHeight * scale) / 2,
    width: resolvedWidth * scale,
    height: resolvedHeight * scale,
  };
  const geometry = casementFrameGeometry(frame, scale, "fixed");
  const assetHref = customAssetHref(props.assetBasePath, FIXED_ASSET_FILENAME);
  const glass = assetHref === undefined ? geometry.glass : mapSourceRect(SOURCE.glass, frame);
  const frameColor = normalizeHexColor(
    props.frameColorHex ?? DEFAULT_CASEMENT_FRAME_COLOR,
    "frameColorHex",
  );
  const generatedId = useId();
  const idPrefix = safeId(
    props.idNamespace ?? `ae-casement-fixed-${generatedId}`,
  );
  const titleId = `${idPrefix}-title`;
  const widthLabel = formatDimension(resolvedWidth);
  const heightLabel = formatDimension(resolvedHeight);
  const showDimensions = props.showDimensions ?? true;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="100%"
      height="100%"
      overflow="visible"
      viewBox={casementViewBox(frame, showDimensions)}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-labelledby={titleId}
      className={props.className}
      style={{
        boxSizing: "border-box",
        paddingRight: showDimensions ? VERTICAL_DIMENSION_RESERVE_PX : undefined,
        paddingBottom: showDimensions
          ? DIMENSION_LABEL_BELOW_LINE_PX + DIMENSION_SCREEN_FONT_SIZE_PX * 0.3 + 2
          : undefined,
      }}
      data-family="CASEMENT_WINDOW"
      data-variant="FIXED"
      data-release={FIXED_RELEASE}
      data-configuration="O"
      data-state="FIXED_NON_OPERABLE"
      data-view="EXTERIOR"
      data-screen-enabled="false"
      data-screen-rendered="false"
      data-frame-color={frameColor}
    >
      <title id={titleId}>{props.locale === "es"
        ? `Casement Fixed Window, fija, ${widthLabel} pulgadas de ancho y ${heightLabel} de alto`
        : `Casement Fixed Window, non-operable, width ${widthLabel} inches, height ${heightLabel} inches`}</title>
      <StructuralBase href={assetHref} geometry={geometry} idPrefix={idPrefix} frameColor={frameColor} />
      <CatalogGlassPanes id={`${idPrefix}-glass`} rects={[glass]} />
      <GlassAppearanceLayer
        rects={[glass]}
        glassTintHex={props.glassTintHex}
        hasCoating={props.hasCoating}
        hasPrivacy={props.hasPrivacy}
      />
      <MuntinLayer
        muntin={props.muntin}
        glassPanels={[{ panelIndex: 1, panelCode: "O", panelLabel: "Center", rect: glass }]}
        frameColorHex={frameColor}
        unitsPerInch={scale}
        idNamespace={idPrefix}
      />
      {showDimensions ? (
        <Dimensions frame={frame} width={widthLabel} height={heightLabel} />
      ) : null}
    </svg>
  );
}
