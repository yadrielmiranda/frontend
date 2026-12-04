import React from "react";
import { shadeDoorColor } from "../door-finish";
import { GlazingBead, WINDOW_GLAZING_BEAD_WIDTH_IN } from "../glazing-bead";
import { whiteWindowLines } from "../window-frame-lines";
import type { GlassOverlayRect as Rect } from "../glass-appearance";

export function singleHungVectorGeometry(
  frame: Rect, unitsPerPixel: number, unitsPerInch: number, lowerLiteRatio: number, fixedLiteRatio = 0,
) {
  const hasFixedBelow = fixedLiteRatio > 0;
  // Reserve daylight in thumbnails smaller than the representative profiles.
  const px = Math.min(unitsPerPixel, frame.width / 34, frame.height / (hasFixedBelow ? 98 : 69));
  const sideFlange = 9 * px;
  const track = 3.8 * px;
  const headFace = 10 * px;
  const sillFace = 19 * px;
  const meetingFace = 10.5 * px; // 9.5 px rail and 1 px clearance above the sash.
  const bottomFace = hasFixedBelow ? headFace : sillFace;
  const availableHeight = frame.height - headFace - meetingFace - bottomFace - (hasFixedBelow ? sillFace : 0);
  const sashWidth = frame.width - 2 * (sideFlange + track);
  const liteCount = hasFixedBelow ? 3 : 2;
  const bead = Math.min(
    WINDOW_GLAZING_BEAD_WIDTH_IN * unitsPerInch,
    sashWidth / 4,
    availableHeight / (4 * liteCount),
  );
  const head = headFace + bead;
  const meeting = meetingFace + 2 * bead;
  // Apply the sash proportion to the daylight openings after reserving the profiles.
  // With a fixed lite below, the sash sill sits above its glazing bead.
  const lowerSeparation = hasFixedBelow ? sillFace + 2 * bead : 0;
  const clearHeight = availableHeight - 2 * liteCount * bead;
  const lowerGlassHeight = clearHeight * lowerLiteRatio;
  const fixedGlassHeight = clearHeight * fixedLiteRatio;
  const upperGlass = {
    x: frame.x + sideFlange + bead,
    y: frame.y + head,
    width: frame.width - 2 * (sideFlange + bead),
    height: clearHeight - lowerGlassHeight - fixedGlassHeight,
  };
  const lowerGlass = {
    x: upperGlass.x + track,
    y: upperGlass.y + upperGlass.height + meeting,
    width: sashWidth - 2 * bead,
    height: lowerGlassHeight,
  };
  const fixedGlass = hasFixedBelow ? {
    ...upperGlass,
    y: lowerGlass.y + lowerGlass.height + lowerSeparation,
    height: fixedGlassHeight,
  } : null;
  const moduleBottom = fixedGlass ? fixedGlass.y - bead : frame.y + frame.height;
  const screenSupportY = moduleBottom - 9 * px;
  const screenSide = Math.min(5 * px, bead);
  const screenRail = Math.min(3.5 * px, bead);
  const screenOuter = {
    x: lowerGlass.x - screenSide, y: lowerGlass.y - screenRail,
    width: lowerGlass.width + 2 * screenSide, height: screenSupportY - lowerGlass.y + screenRail,
  };
  const screenMesh = { ...lowerGlass, height: screenSupportY - lowerGlass.y - screenRail };
  // The screen rail artwork was drawn at 73 template units per 15 drawing pixels.
  const screenDetailScale = 15 * px / 73;
  return { frame, px, bead, track, upperGlass, lowerGlass, fixedGlass, screenOuter, screenMesh, screenSupportY, screenDetailScale };
}

export function SingleHungVectorFrame({ geometry, frameColor, idPrefix }: {
  geometry: ReturnType<typeof singleHungVectorGeometry>;
  frameColor: string;
  idPrefix: string;
}) {
  const { frame, px, bead, track, upperGlass, lowerGlass, fixedGlass } = geometry;
  const beadPx = bead / (6 * WINDOW_GLAZING_BEAD_WIDTH_IN);
  const beadX = upperGlass.x - bead;
  const beadWidth = upperGlass.width + 2 * bead;
  const upperBead = {
    x: beadX, y: upperGlass.y - bead,
    width: beadWidth, height: upperGlass.height + 2 * bead,
  };
  // The lower sash runs behind the meeting rail, between the jamb tracks.
  const lowerBead = {
    x: beadX + track, y: lowerGlass.y - bead,
    width: beadWidth - 2 * track, height: lowerGlass.height + 2 * bead,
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
      <GlazingBead glass={upperGlass} bead={upperBead} px={beadPx} joint="butt" />
      <g stroke="none" data-part="sash-tracks">
        <rect x={beadX} y={railTop} width={track} height={sashBottom - railTop}
          fill={`url(#${trackId})`} />
        <rect x={0} y={railTop} width={track} height={sashBottom - railTop}
          transform={`translate(${beadX + beadWidth} 0) scale(-1 1)`} fill={`url(#${trackId})`} />
      </g>
      <rect x={lowerBead.x} y={railTop} width={lowerBead.width} height={sashBottom - railTop}
        stroke="none" data-part="operable-sash" />
      <GlazingBead glass={lowerGlass} bead={lowerBead} px={beadPx} joint="miter" />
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
            width={beadWidth} height={fixedGlass.y - bead - sashBottom} />
          <GlazingBead glass={fixedGlass} px={beadPx} joint="butt" closeBottom
            bead={{ x: beadX, y: fixedGlass.y - bead, width: beadWidth, height: fixedGlass.height + 2 * bead }} />
        </>
      )}
    </g>
  );
}
