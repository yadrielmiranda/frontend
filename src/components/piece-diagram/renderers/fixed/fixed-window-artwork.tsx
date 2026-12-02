import React from "react";
import { shadeDoorColor } from "../door-finish";
import { CatalogGlassGradient, GlassAppearanceLayer } from "../glass-appearance";
import { MuntinLayer, type ResolvedMuntin } from "../muntin-layer";
import { fixedWindowGeometry } from "./fixed-window-geometry";
import type { FixedWindowShape } from "./fixed-window-shape-diagram";

interface FixedWindowArtworkProps {
  shape: FixedWindowShape;
  width: number;
  height: number;
  secondaryHeight: number | null;
  frameFacePx: number;
  railFacePx: number;
  unitsPerPixel: number;
  frameColorHex: string;
  lineColors?: { joint: string; gasket: string };
  glassTintHex?: string | null;
  hasCoating?: boolean;
  hasPrivacy?: boolean;
  muntin?: ResolvedMuntin | null;
  idPrefix: string;
}

export function FixedWindowArtwork({
  shape, width, height, secondaryHeight, frameFacePx, railFacePx, unitsPerPixel, frameColorHex, glassTintHex,
  hasCoating, hasPrivacy, muntin, idPrefix, lineColors,
}: FixedWindowArtworkProps) {
  const outerHeight = Math.max(height, secondaryHeight ?? 0);
  const isPicture = shape === "PICTURE_WINDOW";
  const face = frameFacePx * unitsPerPixel;
  const verticalFace = railFacePx * unitsPerPixel;
  const geometry = fixedWindowGeometry(shape, width, height, secondaryHeight);
  const yScale = frameFacePx / railFacePx;
  const outlineId = `${idPrefix}-outline`;
  const profileId = yScale === 1 ? outlineId : `${idPrefix}-profile`;
  const profileTransform = yScale === 1 ? undefined : `scale(1 ${1 / yScale})`;
  const outerClipId = `${idPrefix}-outer-clip`;
  const glassMaskId = `${idPrefix}-glass-mask`;
  const glassId = `${idPrefix}-glass`;
  const rubberLip = 0.8 * unitsPerPixel;
  const glazingJoint = 0.55 * unitsPerPixel;
  const aluminumWidth = face - rubberLip;
  const seamEdge = aluminumWidth * 0.62;
  const outerFace = seamEdge - glazingJoint;
  const [r, g, b] = [1, 3, 5].map(start => parseInt(frameColorHex.slice(start, start + 2), 16));
  const nearBlack = 0.2126 * r + 0.7152 * g + 0.0722 * b < 35;
  const jointColor = lineColors?.joint ?? shadeDoorColor(frameColorHex, nearBlack ? 0.22 : -0.52);
  const glass = {
    x: face, y: verticalFace,
    width: width - 2 * face, height: outerHeight - 2 * verticalFace,
  };
  const gridBounds = muntin ? geometry.glassBounds(face, verticalFace) : null;
  const indicatorScale = Math.min(1, glass.width / 4, glass.height / 4);

  return (
    <g data-part="fixed-window-unit" data-width={width} data-height={outerHeight}
      data-frame-face-px={frameFacePx} data-frame-vertical-face-px={railFacePx}>
      <defs>
        <path id={outlineId} data-part="fixed-outline" d={geometry.path} />
        {profileId !== outlineId && (
          <path id={profileId} d={fixedWindowGeometry(shape, width, height, secondaryHeight, yScale).path} />
        )}
        <clipPath id={outerClipId} clipPathUnits="userSpaceOnUse"><use href={`#${outlineId}`} /></clipPath>
        <mask id={glassMaskId} maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse"
          x={0} y={0} width={width} height={outerHeight} style={{ maskType: "luminance" }}>
          <use href={`#${profileId}`} transform={profileTransform}
            fill="white" stroke="black" strokeWidth={2 * face} strokeLinejoin="miter"
            data-part="fixed-glass-mask-edge" />
        </mask>
        <CatalogGlassGradient id={glassId} />
      </defs>
      <g clipPath={`url(#${outerClipId})`} data-layer="STRUCTURAL_BASE"
        data-part={isPicture ? "picture-window-frame" : undefined}
        data-width={width} data-height={outerHeight} data-units-per-inch={1}>
        <use href={`#${outlineId}`} fill={lineColors?.gasket ?? "#17191A"} data-part="fixed-rubber-gasket" />
        <g transform={profileTransform} fill="none" strokeLinejoin="miter" data-layer="WINDOW_FRAME_FINISH">
          <use href={`#${profileId}`} stroke={frameColorHex} strokeWidth={2 * aluminumWidth}
            data-part="fixed-glazing-bead" />
          <use href={`#${profileId}`} stroke={jointColor} strokeWidth={2 * seamEdge} data-part="fixed-glazing-joint" />
          <use href={`#${profileId}`} stroke={frameColorHex} strokeWidth={2 * outerFace}
            data-part="fixed-frame-face" />
          <use href={`#${profileId}`} stroke={jointColor} strokeWidth={1.4 * unitsPerPixel} />
        </g>
        {glass.width > 0 && glass.height > 0 && (
          <g mask={`url(#${glassMaskId})`} data-layer="MUNTIN_GLASS_MASK">
            <rect {...glass} fill={`url(#${glassId})`} data-part={isPicture ? "picture-window-glass" : undefined} />
            <GlassAppearanceLayer rects={[glass]} glassTintHex={glassTintHex} hasCoating={hasCoating} hasPrivacy={hasPrivacy} />
            {gridBounds && <MuntinLayer muntin={muntin}
              glassPanels={[{ panelIndex: 1, panelCode: "O", panelLabel: "Center", rect: gridBounds }]}
              frameColorHex={frameColorHex} unitsPerInch={1} idNamespace={idPrefix} />}
            <g data-layer="FIXED_INDICATOR" pointerEvents="none">
              <g data-part={isPicture ? "picture-window-indicator" : "fixed-indicator"}
                transform={`translate(${geometry.center.x} ${geometry.center.y}) scale(${indicatorScale})`}>
                <ellipse rx={1.02} ry={1.16} fill="none" stroke="#DC0808" strokeWidth={0.30} />
              </g>
            </g>
          </g>
        )}
      </g>
    </g>
  );
}
