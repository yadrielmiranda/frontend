import React from "react";
import { shadeDoorColor } from "../door-finish";
import type { GlassOverlayRect as Rect } from "../glass-appearance";
import { GlazingBead, WINDOW_GLAZING_BEAD_WIDTH_IN } from "../glazing-bead";
import { whiteWindowLines } from "../window-frame-lines";

function inset(rect: Rect, distance: number): Rect {
  return {
    x: rect.x + distance, y: rect.y + distance,
    width: rect.width - 2 * distance, height: rect.height - 2 * distance,
  };
}

type PanelGeometry =
  | { kind: "O"; bead: Rect; glass: Rect }
  | { kind: "X"; side: "left" | "right"; track: Rect; bead: Rect; glass: Rect };

// The local C148 masters place a sill outlet under each meeting stile and one
// near each jamb. The unequal two-lite has a longer cover below its fixed lite.
function sillCaps(frame: Rect, ratios: readonly number[], stiles: Rect[], unit: number) {
  const equalPair = ratios.length === 2 && ratios[0] === 0.5;
  const unequalPair = ratios.length === 2 && !equalPair;
  const quarter = ratios[0] === 0.25;
  const insetFraction = equalPair ? 0.08 : quarter ? 0.05 : 0.059;
  const leftInset = Math.max(frame.width * insetFraction, 1.5 * unit);
  const rightInset = unequalPair ? Math.max(frame.width * 0.088, 2.2 * unit) : leftInset;
  const endWidth = equalPair ? 2.44 : quarter ? 1.3 : 1.9;
  return [
    { x: frame.x + leftInset, width: endWidth },
    ...stiles.map(stile => ({ x: stile.x + stile.width / 2, width: ratios.length === 2 ? 2.44 : 2.7 })),
    { x: frame.x + frame.width - rightInset, width: unequalPair ? 4.2 : endWidth },
  ];
}

// Work in exterior XO/XOX order. OX mirrors the complete product, including
// the track, hardware and glass overlays, around its outer frame.
export function horizontalRollingGeometry(frame: Rect, unitsPerInch: number, ratios: readonly number[]) {
  const unit = Math.min(unitsPerInch, frame.width * Math.min(...ratios) / 7, frame.height / 13);
  const jamb = 1.3 * unit;
  const head = 3.1 * unit;
  const sill = 3.2 * unit;
  const trackDepth = 0.32 * unit;
  const bead = WINDOW_GLAZING_BEAD_WIDTH_IN * unit;
  const stileWidth = 1.45 * unit;
  const y = frame.y + head;
  const height = frame.height - head - sill;
  let ratioSum = 0;
  const stiles = ratios.slice(0, -1).map(ratio => {
    ratioSum += ratio;
    return { x: frame.x + frame.width * ratioSum - stileWidth / 2, y, width: stileWidth, height };
  });
  const panels = ratios.map((_, index): PanelGeometry => {
    const x = index === 0 ? frame.x + jamb : stiles[index - 1].x + stileWidth;
    const right = stiles[index]?.x ?? frame.x + frame.width - jamb;
    const opening = { x, y, width: right - x, height };
    if (index === 1) return { kind: "O", bead: opening, glass: inset(opening, bead) };
    const sash = inset(opening, trackDepth);
    return { kind: "X", side: index === 0 ? "left" : "right", track: opening, bead: sash, glass: inset(sash, bead) };
  });
  return { frame, unit, panels, stiles, trackDepth, screenScale: bead / 26, caps: sillCaps(frame, ratios, stiles, unit) };
}

export function HorizontalRollingVectorFrame({ geometry, frameColor, idPrefix }: {
  geometry: ReturnType<typeof horizontalRollingGeometry>; frameColor: string; idPrefix: string;
}) {
  const { frame, unit, panels, stiles, trackDepth, caps } = geometry;
  const [r, g, b] = [1, 3, 5].map(start => parseInt(frameColor.slice(start, start + 2), 16));
  const isDark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 35;
  const lines = frameColor === "#FFFFFF" ? whiteWindowLines : {
    joint: shadeDoorColor(frameColor, isDark ? 0.23 : -0.38), gasket: "#17191A",
  };
  const trackColor = shadeDoorColor(frameColor, isDark ? 0.09 : -0.12);
  const shadow = shadeDoorColor(frameColor, -0.42);
  const headShadowId = `${idPrefix}-track-head`;
  const sideShadowId = `${idPrefix}-track-side`;
  const capFinishId = `${idPrefix}-weep-cap`;
  const px = unit / 6;
  const capY = frame.y + frame.height - 0.82 * unit;

  return (
    <g data-layer="HORIZONTAL_ROLLING_VECTOR_FRAME" fill={frameColor}
      stroke={lines.joint} color={lines.gasket} strokeWidth={0.55 * px}>
      <defs>
        <linearGradient id={headShadowId} x2="0" y2="1">
          <stop stopColor={shadow} />
          <stop offset="1" stopColor={trackColor} />
        </linearGradient>
        <linearGradient id={sideShadowId}>
          <stop stopColor={trackColor} />
          <stop offset="1" stopColor={shadow} />
        </linearGradient>
        <linearGradient id={`${sideShadowId}-right`} href={`#${sideShadowId}`} x1="1" x2="0" />
        <linearGradient id={capFinishId} x2="0" y2="1">
          <stop stopColor={shadeDoorColor(frameColor, 0.22)} />
          <stop offset="0.45" stopColor={frameColor} />
          <stop offset="1" stopColor={shadeDoorColor(frameColor, isDark ? 0.12 : -0.12)} />
        </linearGradient>
      </defs>
      <rect {...frame} data-part="outer-frame" />
      {panels.map((panel, index) => (
        <React.Fragment key={index}>
          {panel.kind === "X" ? (
            <g data-part="sash-track">
              <rect {...panel.track} fill={trackColor} />
              <rect x={panel.track.x} y={panel.track.y} width={panel.track.width} height={trackDepth}
                stroke="none" fill={`url(#${headShadowId})`} />
              <rect x={panel.side === "left" ? panel.track.x + panel.track.width - trackDepth : panel.track.x}
                y={panel.track.y} width={trackDepth} height={panel.track.height}
                stroke="none" fill={`url(#${panel.side === "left" ? sideShadowId : `${sideShadowId}-right`})`} />
            </g>
          ) : null}
          <g data-part={panel.kind === "X" ? "operable-sash" : "fixed-lite"}>
            <GlazingBead bead={panel.bead} glass={panel.glass} px={px} joint="butt" closeBottom />
          </g>
          {stiles[index] && <rect {...stiles[index]} data-part="meeting-stile" />}
        </React.Fragment>
      ))}
      {caps.map(cap => (
        <g key={cap.x} data-part="sill-weep-cap" stroke="none"
          transform={`translate(${cap.x} ${capY}) scale(${unit * (cap.width / 2.44)} ${unit})`}>
          <rect x="-1.18" y="-0.16" width="2.42" height="0.52" rx="0.22" fill={shadow} opacity="0.36" />
          <rect x="-1.22" y="-0.27" width="2.44" height="0.54" rx="0.22"
            fill={`url(#${capFinishId})`} stroke={lines.joint} strokeWidth="0.045" />
          <path d="M -0.7 0.08 H 0.58 Q 0.69 0.08 0.69 -0.06"
            fill="none" stroke={shadow} strokeWidth="0.10" strokeLinecap="round" />
        </g>
      ))}
    </g>
  );
}
