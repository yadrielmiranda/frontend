import React from "react";
import { shadeDoorColor } from "../door-finish";
import type { GlassOverlayRect as Rect } from "../glass-appearance";
import { GlazingBead, WINDOW_GLAZING_BEAD_WIDTH_IN } from "../glazing-bead";
import { whiteWindowLines } from "../window-frame-lines";

function inset(rect: Rect, depth: number): Rect {
  return {
    x: rect.x + depth, y: rect.y + depth,
    width: rect.width - 2 * depth, height: rect.height - 2 * depth,
  };
}

export function casementFrameGeometry(frame: Rect, unitsPerInch: number, kind: "operable" | "fixed") {
  // Use one scale for all four sides and reserve daylight on very small units.
  const unit = Math.min(unitsPerInch, frame.width / 12, frame.height / 12);
  const sash = kind === "operable" ? inset(frame, 0.8 * unit) : null;
  // The C145 fixed frame has one continuous face up to the bead.
  const bead = sash ? inset(sash, 2.3 * unit) : inset(frame, (3.75 - WINDOW_GLAZING_BEAD_WIDTH_IN) * unit);
  const glass = inset(bead, WINDOW_GLAZING_BEAD_WIDTH_IN * unit);
  return { frame, sash, bead, glass, unit };
}

export function CasementVectorFrame({ geometry, frameColor, idPrefix }: {
  geometry: ReturnType<typeof casementFrameGeometry>; frameColor: string; idPrefix: string;
}) {
  const { frame, sash, bead, glass, unit } = geometry;
  const [r, g, b] = [1, 3, 5].map(start => parseInt(frameColor.slice(start, start + 2), 16));
  const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 45;
  const joint = frameColor === "#FFFFFF" ? whiteWindowLines.joint : shadeDoorColor(frameColor, dark ? 0.22 : -0.32);
  const faceId = `${idPrefix}-face`;
  const face = sash ?? frame;
  const faceRight = face.x + face.width;
  const faceBottom = face.y + face.height;
  const beadRight = bead.x + bead.width;
  const beadBottom = bead.y + bead.height;
  const highlight = 0.065 * unit;

  return (
    <g data-layer="CASEMENT_VECTOR_FRAME" fill={frameColor} stroke={joint}
      color={frameColor === "#FFFFFF" ? "#535A5B" : "#202223"} strokeWidth={0.07 * unit}>
      <defs>
        <linearGradient id={faceId} x2="1" y2="1">
          <stop stopColor={shadeDoorColor(frameColor, 0.05)} />
          <stop offset="0.55" stopColor={frameColor} />
          <stop offset="1" stopColor={shadeDoorColor(frameColor, -0.035)} />
        </linearGradient>
      </defs>
      <rect {...frame} data-part="outer-frame" fill={sash ? frameColor : `url(#${faceId})`} />
      {sash && (
        <>
          <rect {...sash} data-part="operable-sash" fill={`url(#${faceId})`} />
          <path fill="none" stroke={shadeDoorColor(frameColor, 0.22)} strokeWidth={highlight}
            d={`M ${sash.x + highlight} ${faceBottom - highlight} V ${sash.y + highlight} H ${faceRight - highlight}`} />
        </>
      )}
      <path fill="none" opacity={0.32} d={[
        `M ${face.x} ${face.y} L ${bead.x} ${bead.y}`,
        `M ${faceRight} ${face.y} L ${beadRight} ${bead.y}`,
        `M ${face.x} ${faceBottom} L ${bead.x} ${beadBottom}`,
        `M ${faceRight} ${faceBottom} L ${beadRight} ${beadBottom}`,
      ].join(" ")} />
      <GlazingBead bead={bead} glass={glass} px={unit / 6} joint="butt" closeBottom />
    </g>
  );
}
