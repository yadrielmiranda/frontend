import React from "react";
import { shadeDoorColor } from "../door-finish";
import { whiteWindowLines } from "../window-frame-lines";
import type { GlassOverlayRect as Rect } from "../glass-appearance";

export function singleHungVectorGeometry(
  frame: Rect, unitsPerPixel: number, lowerLiteRatio: number, fixedLiteRatio = 0,
) {
  const hasFixedBelow = fixedLiteRatio > 0;
  // Reserve daylight in thumbnails smaller than the representative profiles.
  const px = Math.min(unitsPerPixel, frame.width / 34, frame.height / (hasFixedBelow ? 98 : 69));
  const jamb = 15 * px;
  const head = 16 * px;
  const sill = 25 * px;
  // Glass-to-glass spacing includes both beads and the 9.5 px exposed rail face.
  const meeting = 20 * px;
  // Apply the sash proportion to the daylight openings after reserving the profiles.
  // With a fixed lite below, the sash sill sits above its glazing bead.
  const fixedBeadDepth = 6 * px;
  const lowerSeparation = hasFixedBelow ? sill + fixedBeadDepth : 0;
  const bottomInset = hasFixedBelow ? head : sill;
  const clearHeight = frame.height - head - bottomInset - meeting - lowerSeparation;
  const lowerGlassHeight = clearHeight * lowerLiteRatio;
  const fixedGlassHeight = clearHeight * fixedLiteRatio;
  const upperGlass = {
    x: frame.x + jamb,
    y: frame.y + head,
    width: frame.width - 2 * jamb,
    height: clearHeight - lowerGlassHeight - fixedGlassHeight,
  };
  const lowerGlass = {
    ...upperGlass,
    y: upperGlass.y + upperGlass.height + meeting,
    height: lowerGlassHeight,
  };
  const fixedGlass = hasFixedBelow ? {
    ...upperGlass,
    y: lowerGlass.y + lowerGlass.height + lowerSeparation,
    height: fixedGlassHeight,
  } : null;
  const moduleBottom = fixedGlass ? fixedGlass.y - fixedBeadDepth : frame.y + frame.height;
  const screenSupportY = moduleBottom - 9 * px;
  const screenOuter = {
    x: lowerGlass.x - 5 * px, y: lowerGlass.y - 3.5 * px,
    width: lowerGlass.width + 10 * px, height: screenSupportY - lowerGlass.y + 3.5 * px,
  };
  const screenMesh = { ...lowerGlass, height: screenSupportY - lowerGlass.y - 3.5 * px };
  // The screen mesh and latch artwork uses 73 template units per jamb.
  const screenDetailScale = jamb / 73;
  return { frame, px, upperGlass, lowerGlass, fixedGlass, screenOuter, screenMesh, screenSupportY, screenDetailScale };
}

function GlazingBead({ glass, bead, px, joint, closeBottom = false }: {
  glass: Rect; bead: Rect; px: number; joint: "butt" | "miter";
  closeBottom?: boolean;
}) {
  const lip = 0.8 * px;
  const left = glass.x - lip;
  const top = glass.y - lip;
  const right = glass.x + glass.width + lip;
  const bottom = glass.y + glass.height + lip;
  const beadRight = bead.x + bead.width;
  const beadBottom = bead.y + bead.height;
  const jointTop = joint === "butt" ? top : bead.y;
  const jointBottom = joint === "butt" ? bottom : beadBottom;
  return (
    <g data-part="glazing-bead">
      <rect {...bead} stroke="none" />
      <path data-part="bead-corner-joints" fill="none" d={[
        `M ${bead.x} ${jointTop} L ${left} ${top}`,
        `M ${beadRight} ${jointTop} L ${right} ${top}`,
        `M ${bead.x} ${jointBottom} L ${left} ${bottom}`,
        `M ${beadRight} ${jointBottom} L ${right} ${bottom}`,
      ].join(" ")} />
      <path d={`M ${bead.x} ${beadBottom} V ${bead.y} H ${beadRight} V ${beadBottom}${closeBottom ? " Z" : ""}`} fill="none" />
      <rect x={glass.x - lip / 2} y={glass.y - lip / 2}
        width={glass.width + lip} height={glass.height + lip}
        fill="none" stroke="currentColor" strokeWidth={lip} data-part="rubber-gasket" />
    </g>
  );
}

export function SingleHungVectorFrame({ geometry, frameColor, idPrefix }: {
  geometry: ReturnType<typeof singleHungVectorGeometry>;
  frameColor: string;
  idPrefix: string;
}) {
  const { frame, px, upperGlass, lowerGlass, fixedGlass } = geometry;
  const side = 6 * px;
  const railEdge = 3.5 * px;
  const beadX = upperGlass.x - side;
  const beadWidth = upperGlass.width + 2 * side;
  const upperBead = {
    x: beadX, y: upperGlass.y - side,
    width: beadWidth, height: upperGlass.height + 2 * side,
  };
  // The lower sash runs behind the meeting rail, between the jamb tracks.
  const track = 3.8 * px;
  const lowerBead = {
    x: beadX + track, y: lowerGlass.y - railEdge,
    width: beadWidth - 2 * track, height: lowerGlass.height + railEdge + side,
  };
  const railTop = upperBead.y + upperBead.height;
  const railBottom = lowerBead.y - px;
  const sashBottom = geometry.screenSupportY;
  const [r, g, b] = [1, 3, 5].map(start => parseInt(frameColor.slice(start, start + 2), 16));
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const darkFinish = luminance < 35;
  const lines = frameColor === "#FFFFFF" ? whiteWindowLines : {
    joint: shadeDoorColor(frameColor, darkFinish ? 0.23 : -0.38), gasket: "#17191A",
  };
  const shadow = shadeDoorColor(frameColor, -0.52);
  const reflected = shadeDoorColor(frameColor, darkFinish ? 0.27 : 0.14);
  const trackId = `${idPrefix}-sash-track`;
  const railShadowId = `${idPrefix}-rail-shadow`;
  const sillBevelId = `${idPrefix}-sill-bevel`;
  const bevelTop = sashBottom - 3 * px;

  return (
    <g data-layer="SINGLE_HUNG_VECTOR_FRAME" fill={frameColor} stroke={lines.joint}
      color={lines.gasket} strokeWidth={0.55 * px}>
      <defs>
        <linearGradient id={trackId}>
          <stop stopColor={shadow} />
          <stop offset="0.36" stopColor={shadeDoorColor(frameColor, -0.20)} />
          <stop offset="1" stopColor={reflected} />
        </linearGradient>
        <linearGradient id={railShadowId} x2="0" y2="1">
          <stop stopColor={shadow} />
          <stop offset="1" stopColor={shadow} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={sillBevelId} x2="0" y2="1">
          <stop stopColor={frameColor} />
          <stop offset="1" stopColor={shadeDoorColor(frameColor, luminance < 90 ? 0.23 : -0.28)} />
        </linearGradient>
      </defs>
      <rect {...frame} data-part="outer-frame" />
      <GlazingBead glass={upperGlass} bead={upperBead} px={px} joint="butt" />
      <g stroke="none" data-part="sash-tracks">
        <rect x={beadX} y={railTop} width={track} height={sashBottom - railTop}
          fill={`url(#${trackId})`} />
        <rect x={0} y={railTop} width={track} height={sashBottom - railTop}
          transform={`translate(${beadX + beadWidth} 0) scale(-1 1)`} fill={`url(#${trackId})`} />
      </g>
      <rect x={lowerBead.x} y={railTop} width={lowerBead.width} height={sashBottom - railTop}
        stroke="none" data-part="operable-sash" />
      <GlazingBead glass={lowerGlass} bead={lowerBead} px={px} joint="miter" />
      <polygon data-part="bottom-flange-bevel" fill={`url(#${sillBevelId})`} stroke="none" points={[
        `${lowerBead.x},${bevelTop}`, `${lowerBead.x + lowerBead.width},${bevelTop}`,
        `${beadX + beadWidth},${sashBottom}`, `${beadX},${sashBottom}`,
      ].join(" ")} />
      {/* The top edge also closes the fixed pane's bottom glazing bead. */}
      <rect x={beadX} y={railTop} width={beadWidth} height={railBottom - railTop}
        data-part="meeting-rail" />
      <rect x={beadX} y={railBottom} width={beadWidth} height={3.3 * px}
        fill={`url(#${railShadowId})`} stroke="none" data-part="meeting-rail-shadow" />
      {fixedGlass && (
        <>
          <rect data-part="fixed-panel-divider" x={beadX} y={sashBottom}
            width={beadWidth} height={fixedGlass.y - side - sashBottom} />
          <GlazingBead glass={fixedGlass} px={px} joint="butt" closeBottom
            bead={{ x: beadX, y: fixedGlass.y - side, width: beadWidth, height: fixedGlass.height + 2 * side }} />
        </>
      )}
    </g>
  );
}
