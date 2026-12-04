// Authentic Evolution runtime release C148 FINAL.
// Approved Horizontal Rolling Window family, exterior view.
// Independent from the existing hinged-product O/X/XX runtime.
import React, { useId } from "react";
import {
  DIMENSION_COLOR,
  DIMENSION_FONT_FAMILY,
  DIMENSION_FONT_WEIGHT,
  dimensionMetrics,
  expandedViewBox,
} from "../dimension-style";
import {
  DIMENSION_LABEL_ABOVE_LINE_PX,
  DIMENSION_LABEL_BELOW_LINE_PX,
  DIMENSION_SCREEN_FONT_SIZE_PX,
  DimensionText,
  VERTICAL_DIMENSION_RESERVE_PX,
  VerticalDimensionText,
} from "../dimension-text";
import { useDrawingScale } from "../use-drawing-scale";
import { CatalogGlassPanes, GlassAppearanceLayer } from "../glass-appearance";
import {
  MuntinLayer,
  type MuntinGlassPanel,
  type ResolvedMuntin,
} from "../muntin-layer";
import {
  DEFAULT_MOVEMENT_INDICATOR_COLOR,
  HorizontalRollerMovementIndicators,
  normalizeMovementIndicatorColor,
} from "./movement-indicators";
import { HorizontalRollingScreenLayer } from "./screen-layer";
import { HorizontalRollingVectorFrame, horizontalRollingGeometry } from "./horizontal-rolling-vector-frame";

export type HorizontalRollingWindowConfiguration = "OX" | "XO" | "XOX";
export type HorizontalRollingWindowTwoLiteSplit =
  | "1/2-1/2"
  | "2/3-1/3"
  | "1/3-2/3";
export type HorizontalRollingWindowThreeLiteSplit =
  | "1/3-1/3-1/3"
  | "1/4-1/2-1/4";
export type HorizontalRollingWindowSplit =
  | HorizontalRollingWindowTwoLiteSplit
  | HorizontalRollingWindowThreeLiteSplit;
export type HorizontalRollingWindowDimension = number | string;

interface HorizontalRollingWindowCommonProps {
  locale?: "en" | "es";
  width: HorizontalRollingWindowDimension;
  height: HorizontalRollingWindowDimension;
  screenEnabled: boolean;
  movementIndicatorColor?: string;
  /** Controls both the window frame and the screen frame. */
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

export type HorizontalRollingWindowDiagramProps =
  HorizontalRollingWindowCommonProps &
    (
      | {
          configuration: "OX";
          split?: "1/2-1/2" | "2/3-1/3";
        }
      | {
          configuration: "XO";
          split?: "1/2-1/2" | "1/3-2/3";
        }
      | {
          configuration: "XOX";
          split: HorizontalRollingWindowThreeLiteSplit;
        }
    );

const RELEASE = "C148_FINAL";
const VIEWBOX = { width: 2048, height: 2048 } as const;
const HALF_PRODUCT_REGION = {
  left: 220,
  top: 360,
  width: 1400,
  height: 1120,
} as const;
const FAMILY_PRODUCT_REGION = {
  left: 250,
  top: 390,
  width: 1400,
  height: 933,
} as const;
const DIMENSIONS = dimensionMetrics(VIEWBOX.width);
export const DEFAULT_FRAME_COLOR = "#FFFFFF";
type Panel = "O" | "X";

interface LayoutSpec {
  configuration: HorizontalRollingWindowConfiguration;
  split: HorizontalRollingWindowSplit;
  mirrorProduct: boolean;
  ratios: readonly number[];
  panels: readonly Panel[];
  preserveC040DimensionLayout: boolean;
}

function resolveLayout(configuration: unknown, split: unknown): LayoutSpec {
  if (configuration === "OX") {
    const resolvedSplit = split === undefined ? "1/2-1/2" : split;
    if (resolvedSplit === "1/2-1/2") {
      return {
        configuration,
        split: resolvedSplit,
        mirrorProduct: true,
        ratios: [1 / 2, 1 / 2],
        panels: ["O", "X"],
        preserveC040DimensionLayout: true,
      };
    }
    if (resolvedSplit === "2/3-1/3") {
      return {
        configuration,
        split: resolvedSplit,
        mirrorProduct: true,
        ratios: [2 / 3, 1 / 3],
        panels: ["O", "X"],
        preserveC040DimensionLayout: false,
      };
    }
    throw new Error(
      "Horizontal Rolling Window OX split must be 1/2-1/2 or 2/3-1/3",
    );
  }

  if (configuration === "XO") {
    const resolvedSplit = split === undefined ? "1/2-1/2" : split;
    if (resolvedSplit === "1/2-1/2") {
      return {
        configuration,
        split: resolvedSplit,
        mirrorProduct: false,
        ratios: [1 / 2, 1 / 2],
        panels: ["X", "O"],
        preserveC040DimensionLayout: true,
      };
    }
    if (resolvedSplit === "1/3-2/3") {
      return {
        configuration,
        split: resolvedSplit,
        mirrorProduct: false,
        ratios: [1 / 3, 2 / 3],
        panels: ["X", "O"],
        preserveC040DimensionLayout: false,
      };
    }
    throw new Error(
      "Horizontal Rolling Window XO split must be 1/2-1/2 or 1/3-2/3",
    );
  }

  if (configuration === "XOX") {
    if (split === "1/3-1/3-1/3") {
      return {
        configuration,
        split,
        mirrorProduct: false,
        ratios: [1 / 3, 1 / 3, 1 / 3],
        panels: ["X", "O", "X"],
        preserveC040DimensionLayout: false,
      };
    }
    if (split === "1/4-1/2-1/4") {
      return {
        configuration,
        split,
        mirrorProduct: false,
        ratios: [1 / 4, 1 / 2, 1 / 4],
        panels: ["X", "O", "X"],
        preserveC040DimensionLayout: false,
      };
    }
    throw new Error(
      "Horizontal Rolling Window XOX split must be 1/3-1/3-1/3 or 1/4-1/2-1/4",
    );
  }

  throw new Error(
    `Horizontal Rolling Window configuration must be OX, XO, or XOX; received ${String(configuration)}`,
  );
}

function parsePositiveDimension(
  value: HorizontalRollingWindowDimension,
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
    `${name} must be positive, for example 60, 60.5, or \"60 1/2\"`,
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

function safeId(value: string): string {
  const normalized = value.replace(/[^A-Za-z0-9_-]/g, "");
  return normalized || "hrw-c148";
}

export function HorizontalRollingWindowDiagram(
  props: HorizontalRollingWindowDiagramProps,
): React.ReactElement {
  const {
    configuration,
    split,
    width,
    height,
    screenEnabled,
    movementIndicatorColor = DEFAULT_MOVEMENT_INDICATOR_COLOR,
    frameColorHex = DEFAULT_FRAME_COLOR,
    glassTintHex,
    hasCoating = false,
    hasPrivacy = false,
    muntin,
    showDimensions = true,
    idNamespace,
    className,
  } = props;

  const layout = resolveLayout(configuration, split);
  const normalizedMovementIndicatorColor = normalizeMovementIndicatorColor(
    movementIndicatorColor,
  );
  const normalizedFrameColor = normalizeMovementIndicatorColor(frameColorHex);
  if (typeof screenEnabled !== "boolean") {
    throw new Error("screenEnabled must be an explicit boolean");
  }

  const resolvedWidth = parsePositiveDimension(width, "width");
  const resolvedHeight = parsePositiveDimension(height, "height");
  const productRegion = layout.preserveC040DimensionLayout
    ? HALF_PRODUCT_REGION
    : FAMILY_PRODUCT_REGION;
  const scale = Math.min(
    productRegion.width / resolvedWidth,
    productRegion.height / resolvedHeight,
  );
  const productWidth = resolvedWidth * scale;
  const productHeight = resolvedHeight * scale;
  const productX =
    productRegion.left + (productRegion.width - productWidth) / 2;
  const productY =
    productRegion.top + (productRegion.height - productHeight) / 2;

  const reactId = useId();
  const namespace = safeId(`${idNamespace ?? "hrw-c148"}-${reactId}`);
  const titleId = `${namespace}-title`;
  const arrowStartId = `${namespace}-arrow-start`;
  const arrowEndId = `${namespace}-arrow-end`;
  const frame = { x: productX, y: productY, width: productWidth, height: productHeight };
  const canonicalRatios = layout.mirrorProduct ? [...layout.ratios].reverse() : layout.ratios;
  const geometry = horizontalRollingGeometry(frame, scale, canonicalRatios);
  const { panels, screenScale } = geometry;
  const glassAppearanceRects = panels.map(panel => panel.glass);
  // Muntin selections are numbered from the exterior left, also on mirrored OX.
  const muntinGlassPanels: MuntinGlassPanel[] = panels.map((panel, index) => {
    const visualIndex = layout.mirrorProduct ? panels.length - 1 - index : index;
    return {
      panelIndex: visualIndex + 1,
      panelCode: panel.kind,
      panelLabel: visualIndex === 0 ? "Left" : visualIndex === panels.length - 1 ? "Right" : "Center",
      rect: panel.glass,
    };
  });
  const screenPanels = panels.flatMap(panel => panel.kind === "X" ? [{
    outer: panel.bead, mesh: panel.glass, scaleX: screenScale, scaleY: screenScale,
    pullTabs: { side: panel.side, unitsPerInch: scale },
  }] : []);
  const movementPanels = layout.mirrorProduct ? [...panels].reverse() : panels;
  const movementCenterY = panels[0].glass.y + panels[0].glass.height / 2;
  const horizontalY =
    productY +
    productHeight +
    (layout.preserveC040DimensionLayout ? 112 : 137);
  const verticalX =
    productX +
    productWidth +
    (layout.preserveC040DimensionLayout ? 112 : 85);
  const segmentY = productY - 60;
  const viewportPadding = DIMENSIONS.fontSize * 0.3;
  const sideDimensionOffset = layout.preserveC040DimensionLayout ? 112 : 85;
  const bottomDimensionOffset =
    layout.preserveC040DimensionLayout ? 112 : 137;
  const viewBox = expandedViewBox(
    { x: productX, y: productY, width: productWidth, height: productHeight },
    showDimensions
      ? {
          top: layout.preserveC040DimensionLayout
            ? viewportPadding
            : 60 + 24 + DIMENSIONS.fontSize + viewportPadding,
          right: sideDimensionOffset + viewportPadding,
          bottom: bottomDimensionOffset + viewportPadding,
          left: viewportPadding,
        }
      : {
          top: viewportPadding,
          right: viewportPadding,
          bottom: viewportPadding,
          left: viewportPadding,
        },
  );
  const { svgRef, unitsPerPixel } = useDrawingScale(viewBox, Math.max(productWidth, productHeight));
  const mirrorTransform = `translate(${2 * productX + productWidth} 0) scale(-1 1)`;
  const productLayers = (
    <g
      data-part="c148-product-layers"
      data-screen-composition-order="VECTOR_FRAME__CATALOG_GLASS_BASE__GLASS_APPEARANCE__MUNTIN__INDICATORS__PROCEDURAL_SCREEN"
    >
      <HorizontalRollingVectorFrame geometry={geometry} frameColor={normalizedFrameColor} idPrefix={namespace} />
      <CatalogGlassPanes id={`${namespace}-glass`} rects={glassAppearanceRects} />
      <GlassAppearanceLayer
        rects={glassAppearanceRects}
        glassTintHex={glassTintHex}
        hasCoating={hasCoating}
        hasPrivacy={hasPrivacy}
      />
      <MuntinLayer
        muntin={muntin}
        glassPanels={muntinGlassPanels}
        frameColorHex={normalizedFrameColor}
        unitsPerInch={scale}
        idNamespace={`${namespace}-muntin`}
      />
      <HorizontalRollerMovementIndicators
        panels={movementPanels}
        centerY={movementCenterY}
        movementIndicatorColor={normalizedMovementIndicatorColor}
        idNamespace={`${namespace}-movement`}
        mirrorDirectionMetadata={layout.mirrorProduct}
      />
      {screenEnabled ? (
        <HorizontalRollingScreenLayer
          panels={screenPanels}
          frameColorHex={normalizedFrameColor}
          idNamespace={`${namespace}-screen`}
          meshUnitsPerPixel={unitsPerPixel}
        />
      ) : null}
    </g>
  );

  let cumulativeRatio = 0;
  const liteSegments = layout.ratios.map((ratio, index) => {
    const startRatio = cumulativeRatio;
    cumulativeRatio += ratio;
    const endRatio =
      index === layout.ratios.length - 1 ? 1 : cumulativeRatio;
    return {
      panel: layout.panels[index],
      x1: productX + productWidth * startRatio,
      x2: productX + productWidth * endRatio,
      nominalWidth: resolvedWidth * ratio,
    };
  });

  const title = props.locale === "es"
    ? `Horizontal Rolling Window ${layout.configuration} ${layout.split}, ${formatDimension(resolvedWidth)} por ${formatDimension(resolvedHeight)} pulgadas, ${screenEnabled ? "con" : "sin"} mosquitero, marco ${normalizedFrameColor}`
    : `Horizontal Rolling Window ${layout.configuration} ${layout.split}, ${formatDimension(resolvedWidth)} by ${formatDimension(resolvedHeight)} inches, screen ${screenEnabled ? "on" : "off"}, frame ${normalizedFrameColor}`;

  return (
    <svg
      ref={screenEnabled ? svgRef : undefined}
      xmlns="http://www.w3.org/2000/svg"
      width="100%"
      height="100%"
      overflow="visible"
      viewBox={viewBox}
      style={{
        boxSizing: "border-box",
        paddingRight: showDimensions ? VERTICAL_DIMENSION_RESERVE_PX : undefined,
        paddingBottom: showDimensions
          ? DIMENSION_LABEL_BELOW_LINE_PX + DIMENSION_SCREEN_FONT_SIZE_PX * 0.3 + 2
          : undefined,
      }}
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="geometricPrecision"
      role="img"
      aria-labelledby={titleId}
      className={className}
      data-release={RELEASE}
      data-family="HORIZONTAL_ROLLING_WINDOW"
      data-view="EXTERIOR"
      data-configuration={layout.configuration}
      data-split={layout.split}
      data-panels={layout.panels.join("-")}
      data-lite-widths={liteSegments
        .map((segment) => Number(segment.nominalWidth.toFixed(10)))
        .join(",")}
      data-screen-enabled={String(screenEnabled)}
      data-movement-indicator-color={normalizedMovementIndicatorColor}
      data-frame-color={normalizedFrameColor}
      data-width={resolvedWidth}
      data-height={resolvedHeight}
    >
      <title id={titleId}>{title}</title>
      <defs>
        <marker
          id={arrowStartId}
          markerWidth={DIMENSIONS.terminalLength}
          markerHeight={DIMENSIONS.terminalHalfWidth * 2}
          refX={DIMENSIONS.terminalLength / 14}
          refY={DIMENSIONS.terminalHalfWidth}
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path
            d={`M ${DIMENSIONS.terminalLength} 0 L 0 ${DIMENSIONS.terminalHalfWidth} L ${DIMENSIONS.terminalLength} ${DIMENSIONS.terminalHalfWidth * 2} Z`}
            fill={DIMENSION_COLOR}
          />
        </marker>
        <marker
          id={arrowEndId}
          markerWidth={DIMENSIONS.terminalLength}
          markerHeight={DIMENSIONS.terminalHalfWidth * 2}
          refX={(DIMENSIONS.terminalLength * 13) / 14}
          refY={DIMENSIONS.terminalHalfWidth}
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path
            d={`M 0 0 L ${DIMENSIONS.terminalLength} ${DIMENSIONS.terminalHalfWidth} L 0 ${DIMENSIONS.terminalHalfWidth * 2} Z`}
            fill={DIMENSION_COLOR}
          />
        </marker>
      </defs>

      {layout.mirrorProduct ? (
        <g transform={mirrorTransform}>{productLayers}</g>
      ) : (
        productLayers
      )}

      {showDimensions ? (
        <g
          fill="none"
          stroke={DIMENSION_COLOR}
          strokeWidth={DIMENSIONS.strokeWidth}
          fontFamily={DIMENSION_FONT_FAMILY}
        >
          {!layout.preserveC040DimensionLayout
            ? liteSegments.map((segment, index) => (
                <g key={`${segment.panel}-${index}`}>
                  <line
                    x1={segment.x1}
                    y1={segmentY}
                    x2={segment.x2}
                    y2={segmentY}
                    markerStart={`url(#${arrowStartId})`}
                    markerEnd={`url(#${arrowEndId})`}
                  />
                  <DimensionText
                    x={(segment.x1 + segment.x2) / 2}
                    y={segmentY}
                    textAnchor="middle"
                    fill={DIMENSION_COLOR}
                    stroke="none"
                    fallbackFontSize={DIMENSIONS.fontSize}
                    fontWeight={DIMENSION_FONT_WEIGHT}
                    screenOffsetYPx={DIMENSION_LABEL_ABOVE_LINE_PX}
                  >
                    W. {formatDimension(segment.nominalWidth)}&quot;
                  </DimensionText>
                </g>
              ))
            : null}

          <line
            x1={productX}
            y1={horizontalY}
            x2={productX + productWidth}
            y2={horizontalY}
            markerStart={`url(#${arrowStartId})`}
            markerEnd={`url(#${arrowEndId})`}
          />
          <line
            x1={verticalX}
            y1={productY}
            x2={verticalX}
            y2={productY + productHeight}
            markerStart={`url(#${arrowStartId})`}
            markerEnd={`url(#${arrowEndId})`}
          />
          <DimensionText
            x={productX + productWidth / 2}
            y={horizontalY}
            textAnchor="middle"
            fill={DIMENSION_COLOR}
            stroke="none"
            fallbackFontSize={DIMENSIONS.fontSize}
            fontWeight={DIMENSION_FONT_WEIGHT}
            screenOffsetYPx={DIMENSION_LABEL_BELOW_LINE_PX}
          >
            W. {formatDimension(resolvedWidth)}&quot;
          </DimensionText>
          <VerticalDimensionText
            x={verticalX}
            y={productY + productHeight / 2}
            fill={DIMENSION_COLOR}
            stroke="none"
            fallbackFontSize={DIMENSIONS.fontSize}
            fontWeight={DIMENSION_FONT_WEIGHT}
          >
            H. {formatDimension(resolvedHeight)}&quot;
          </VerticalDimensionText>
        </g>
      ) : null}
    </svg>
  );
}

export default HorizontalRollingWindowDiagram;
