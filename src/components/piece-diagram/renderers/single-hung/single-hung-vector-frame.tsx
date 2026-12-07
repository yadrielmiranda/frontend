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
  const horizontalFlange = 10 * px;
  const fixedDividerHeight = hasFixedBelow ? 9 * px : 0;
  // Only the exposed edge of each jamb track is visible beside the moving sash.
  const track = Math.min(1.25 * px, 0.25 * unitsPerInch);
  const meetingFace = 10.5 * px; // 9.5 px rail and 1 px clearance above the sash.
  const sashBottomRailHeight = Math.min(1.5 * unitsPerInch, 10 * px);
  const availableHeight = frame.height - 2 * horizontalFlange - meetingFace - fixedDividerHeight - sashBottomRailHeight;
  const openingWidth = frame.width - 2 * sideFlange;
  const sashWidth = openingWidth - 2 * track;
  const liteCount = hasFixedBelow ? 3 : 2;
  const bead = Math.min(
    WINDOW_GLAZING_BEAD_WIDTH_IN * unitsPerInch,
    sashWidth / 4,
    availableHeight / (4 * liteCount),
  );
  const head = horizontalFlange + bead;
  // Apply the sash proportion to the daylight openings after reserving the profiles.
  const clearHeight = availableHeight - 2 * liteCount * bead;
  const lowerGlassHeight = clearHeight * lowerLiteRatio;
  const fixedGlassHeight = clearHeight * fixedLiteRatio;
  const upperGlass = {
    x: frame.x + sideFlange + bead,
    y: frame.y + head,
    width: openingWidth - 2 * bead,
    height: clearHeight - lowerGlassHeight - fixedGlassHeight,
  };
  const meetingRail = {
    x: frame.x + sideFlange, y: upperGlass.y + upperGlass.height + bead,
    width: openingWidth, height: meetingFace - px,
  };
  const railBottom = meetingRail.y + meetingRail.height;
  const lowerGlass = {
    x: upperGlass.x + track,
    y: railBottom + px + bead,
    width: sashWidth - 2 * bead,
    height: lowerGlassHeight,
  };
  const sashBottomRail = {
    x: lowerGlass.x - bead, y: lowerGlass.y + lowerGlass.height + bead,
    width: sashWidth, height: sashBottomRailHeight,
  };
  // The closed sash and the exterior screen rest on the same sill.
  const screenSupportY = sashBottomRail.y + sashBottomRail.height;
  const fixedGlass = hasFixedBelow ? {
    ...upperGlass,
    y: screenSupportY + fixedDividerHeight + bead,
    height: fixedGlassHeight,
  } : null;
  // The exterior screen spans the jamb pocket from the meeting rail to the sill.
  const screenOuter = {
    x: meetingRail.x, y: railBottom, width: openingWidth, height: screenSupportY - railBottom,
  };
  const screenSide = Math.min(5 * px, bead);
  const screenRail = Math.min(3.5 * px, bead);
  const screenMesh = {
    x: screenOuter.x + screenSide, y: screenOuter.y + screenRail,
    width: screenOuter.width - 2 * screenSide, height: screenOuter.height - 2 * screenRail,
  };
  // The screen rail artwork was drawn at 73 template units per 15 drawing pixels.
  const screenDetailScale = 15 * px / 73;
  return { frame, px, bead, track, meetingRail, sashBottomRail, upperGlass, lowerGlass, fixedGlass, screenOuter, screenMesh, screenSupportY, screenDetailScale };
}

export function SingleHungVectorFrame({ geometry, frameColor, idPrefix }: {
  geometry: ReturnType<typeof singleHungVectorGeometry>;
  frameColor: string;
  idPrefix: string;
}) {
  const { frame, px, bead, track, meetingRail, sashBottomRail, upperGlass, lowerGlass, fixedGlass } = geometry;
  const beadPx = bead / (6 * WINDOW_GLAZING_BEAD_WIDTH_IN);
  const beadX = meetingRail.x;
  const beadWidth = meetingRail.width;
  const upperBead = {
    x: beadX, y: upperGlass.y - bead,
    width: beadWidth, height: upperGlass.height + 2 * bead,
  };
  // The lower sash runs behind the meeting rail, between the jamb tracks.
  const lowerBead = {
    x: beadX + track, y: lowerGlass.y - bead,
    width: beadWidth - 2 * track, height: lowerGlass.height + 2 * bead,
  };
  const railTop = meetingRail.y;
  const railBottom = railTop + meetingRail.height;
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
      <GlazingBead glass={lowerGlass} bead={lowerBead} px={beadPx} joint="butt" />
      <path data-part="sash-bottom-rail" d={`M ${sashBottomRail.x} ${sashBottom} V ${sashBottomRail.y} H ${sashBottomRail.x + sashBottomRail.width} V ${sashBottom}${fixedGlass ? "" : " Z"}`} />
      {/* The top edge also closes the fixed pane's bottom glazing bead. */}
      <rect {...meetingRail} data-part="meeting-rail" />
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
