import React, { useId } from "react";

import { DIMENSION_COLOR, expandedViewBox } from "../dimension-style";
import { DimensionText, VerticalDimensionText, VERTICAL_DIMENSION_RESERVE_PX } from "../dimension-text";
import { doorFinish, DoorFrameGradient, DoorGlassGradient } from "../door-finish";
import { GlassAppearanceLayer } from "../glass-appearance";

type Props = {
  locale: "en" | "es";
  width: number;
  height: number;
  maxSectionHeightIn: number;
  frameColorHex: string;
  glassTintHex?: string | null;
  hasCoating: boolean;
  hasPrivacy: boolean;
  showDimensions: boolean;
  className?: string;
};

export function Series870GarageDoorDiagram({
  locale, width, height, maxSectionHeightIn, frameColorHex, glassTintHex,
  hasCoating, hasPrivacy, showDimensions, className,
}: Props) {
  const id = `garage-870-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const sectionCount = Math.ceil(height / maxSectionHeightIn);
  if (!Number.isSafeInteger(sectionCount) || sectionCount < 1 || sectionCount > 120) return null;

  // JA-1689-24, sheets 102–103: frame width determines which typical elevation to show.
  const paneCount = width <= 122 ? 1 : 2;
  const sectionHeight = height / sectionCount;
  // Approximate exposed aluminum faces for the exterior view, in inches.
  const endStile = Math.min(paneCount === 1 ? 3.75 : 6.75, width * 0.12);
  const centerStile = paneCount === 2 ? 4.25 : 0;
  const rail = Math.min(3, sectionHeight * 0.2);
  const paneWidth = (width - 2 * endStile - centerStile) / paneCount;
  const sections = Array.from({ length: sectionCount }, (_, row) => {
    const y = row * sectionHeight;
    const panes = Array.from({ length: paneCount }, (_, column) => ({
      x: endStile + column * (paneWidth + centerStile),
      y: y + rail,
      width: paneWidth,
      height: sectionHeight - 2 * rail,
    }));
    return { y, panes };
  });

  const finish = doorFinish(frameColorHex);
  const label = locale === "es" ? "Puerta de garaje serie 870, vista exterior" : "Series 870 garage door, exterior view";
  const unit = Math.max(width, height) / 1000;
  const viewBox = expandedViewBox({ x: 0, y: 0, width, height }, showDimensions
    ? { top: 78 * unit, right: 115 * unit, bottom: 20 * unit, left: 20 * unit }
    : { top: unit, right: unit, bottom: unit, left: unit });
  const yDim = -36 * unit;
  const xDim = width + 36 * unit;
  const arrow = Math.min(width, height) * 0.045;

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={viewBox} width="100%" height="100%"
      className={className} role="img" aria-labelledby={`${id}-title`} overflow="visible"
      style={showDimensions ? { boxSizing: "border-box", paddingTop: 20, paddingRight: VERTICAL_DIMENSION_RESERVE_PX } : undefined}
      data-view="EXTERIOR" data-section-count={sectionCount} data-frame-color={frameColorHex}>
      <title id={`${id}-title`}>{label}</title>
      <defs>
        <DoorFrameGradient id={`${id}-frame`} finish={finish} />
        <DoorGlassGradient id={`${id}-glass`} />
      </defs>
      {sections.map(({ y, panes }, row) => (
        <g key={row} data-row={row + 1}>
          <rect x={0} y={y} width={width} height={sectionHeight} data-part="section-frame"
            fill={`url(#${id}-frame)`} stroke={finish("#80888A", -0.45)} strokeWidth={0.22} />
          {panes.map((pane, column) => (
            <rect key={column} {...pane} data-material="glass" data-part="section-glass"
              fill={`url(#${id}-glass)`} stroke={finish("#6D777B", -0.55)} strokeWidth={0.3} />
          ))}
          <GlassAppearanceLayer rects={panes} glassTintHex={glassTintHex} hasCoating={hasCoating} hasPrivacy={hasPrivacy} />
        </g>
      ))}
      <path d={`M0 ${arrow / 2} v${-arrow} m${-arrow / 4} ${arrow / 4} l${arrow / 4} ${-arrow / 4} l${arrow / 4} ${arrow / 4}`}
        transform={`translate(${width / 2} ${height / 2})`} fill="none" stroke="#CE3030" strokeWidth={2 * unit}
        data-layer="UPWARD_MOVEMENT" />
      {showDimensions && (
        <g fill="none" stroke={DIMENSION_COLOR} strokeWidth={1.3 * unit} data-dimensions="VISIBLE">
          <path d={`M0 ${-9 * unit} V${yDim - 10 * unit} M${width} ${-9 * unit} V${yDim - 10 * unit} M0 ${yDim} H${width}
            M${width + 9 * unit} 0 H${xDim + 10 * unit} M${width + 9 * unit} ${height} H${xDim + 10 * unit} M${xDim} 0 V${height}`} />
          <DimensionText x={width / 2} y={yDim - 13 * unit} textAnchor="middle" fallbackFontSize={26 * unit}>{`F.W. ${width}″`}</DimensionText>
          <VerticalDimensionText x={xDim} y={height / 2} fallbackFontSize={26 * unit}>{`F.H. ${height}″`}</VerticalDimensionText>
        </g>
      )}
    </svg>
  );
}
