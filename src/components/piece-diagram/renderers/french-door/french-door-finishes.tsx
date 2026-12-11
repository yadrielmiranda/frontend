import React from "react";
import { doorFinish, shadeDoorColor } from "../door-finish";
import { CatalogGlassGradient } from "../glass-appearance";
import { JOINED_JAMB_INCHES, type JoinedJambs } from "./series-600-frame-joint";

export function CommercialCHandle({ x, y, scale, glassSide, frameColor }: {
  x: number; y: number; scale: number; glassSide: "left" | "right"; frameColor: string;
}) {
  // The returns attach to the lock stile; the grip projects toward the glass.
  const pull = "M0 -5.1 Q1.85 -5 1.85 -3.95 V3.95 Q1.85 5 0 5.1";
  return <g data-part="c-handle"
    transform={`translate(${x} ${y}) scale(${glassSide === "left" ? -scale : scale} ${scale})`}
    fill="none" strokeLinecap="round">
    <path d={pull} transform="translate(.12 .16)" stroke="#000" strokeWidth=".94" opacity=".28" />
    <path d={pull} stroke={shadeDoorColor(frameColor, -0.48)} strokeWidth=".82" />
    <path d={pull} stroke={frameColor} strokeWidth=".54" />
    <path d={pull} transform="translate(-.11 -.07)" stroke={shadeDoorColor(frameColor, 0.32)} strokeWidth=".16" />
  </g>;
}

type FrameSurfaceProps = {
  idNamespace: string; frameColor: string; includeHardware?: boolean;
  width: number; height: number; profileScale: number; joined?: JoinedJambs;
  // Leaves inside an integrated frame need only the glass and hardware finishes.
  part?: "single-frame" | "double-frame" | "sidelite-frame" | "french-door-transom-frame";
};

export function FrenchDoorFrameSurface({
  idNamespace, frameColor, includeHardware = true, width, height, profileScale, joined, part,
}: FrameSurfaceProps) {
  const finish = doorFinish(frameColor);
  const id = (part: string) => `${idNamespace}-${part}`;
  const faceWidth = JOINED_JAMB_INCHES * profileScale;
  return <>
    <defs>
      <CatalogGlassGradient id={id("glass")} />
      {includeHardware && <>
        <linearGradient id={id("barrel")} x2="100%" y2="0%">
          <stop stopColor="#272529" stopOpacity=".48" />
          <stop offset=".15" stopColor="#787479" stopOpacity=".3" />
          <stop offset=".32" stopColor="white" stopOpacity=".45" />
          <stop offset=".61" stopColor="white" stopOpacity=".24" />
          <stop offset=".85" stopColor="#8D888D" stopOpacity=".32" />
          <stop offset="1" stopColor="#252329" stopOpacity=".4" />
        </linearGradient>
        <radialGradient id={id("bore")} cx="82%" cy="78%" r="83%">
          <stop stopColor="#373431" />
          <stop offset=".56" stopColor="#292622" />
          <stop offset=".83" stopColor="#12100F" />
          <stop offset="1" stopColor="#080807" />
        </radialGradient>
      </>}
    </defs>
    {part && <rect x={0} y={0} width={width} height={height} fill={frameColor}
      stroke={finish("#929A9C", -0.38)} strokeWidth={0.1 * profileScale} data-part={part} />}
    {joined?.left && <rect x={0} y={0} width={faceWidth} height={height} fill={frameColor} data-part="joined-frame-face" />}
    {joined?.right && <rect x={width - faceWidth} y={0} width={faceWidth} height={height} fill={frameColor} data-part="joined-frame-face" />}
  </>;
}
