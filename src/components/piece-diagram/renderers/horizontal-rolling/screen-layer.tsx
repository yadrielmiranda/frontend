import React from "react";

import { shadeDoorColor } from "../door-finish";
import { normalizeMovementIndicatorColor } from "./movement-indicators";

export interface HorizontalRollingScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HorizontalRollingScreenPanelGeometry {
  outer: HorizontalRollingScreenRect;
  mesh: HorizontalRollingScreenRect;
  scaleX: number;
  scaleY: number;
}

const SCREEN_THREAD_COLOR = "#000000";
const SCREEN_PATTERN_PX = 7;
const SCREEN_STROKE_PX = 1;
const SCREEN_OPACITY = 0.34;

function safeId(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, "") || "ae-hr-screen";
}

function screenRing(
  outer: HorizontalRollingScreenRect,
  mesh: HorizontalRollingScreenRect,
): string {
  return [
    `M ${outer.x} ${outer.y}`,
    `H ${outer.x + outer.width}`,
    `V ${outer.y + outer.height}`,
    `H ${outer.x}`,
    "Z",
    `M ${mesh.x} ${mesh.y}`,
    `H ${mesh.x + mesh.width}`,
    `V ${mesh.y + mesh.height}`,
    `H ${mesh.x}`,
    "Z",
  ].join(" ");
}

/**
 * Draws the same procedural screen material used by Single Hung. The layer is
 * created only for X panels, so no screen PNG is required.
 */
export function HorizontalRollingScreenLayer({
  panels,
  frameColorHex,
  idNamespace,
}: {
  panels: readonly HorizontalRollingScreenPanelGeometry[];
  frameColorHex: string;
  idNamespace: string;
}): React.ReactElement {
  const face = normalizeMovementIndicatorColor(frameColorHex);
  const shadow = shadeDoorColor(face, -0.28);
  const edge = shadeDoorColor(face, -0.38);
  const prefix = safeId(idNamespace);
  const patternId = `${prefix}-mesh`;

  return (
    <g
      data-layer="SCREEN"
      data-screen="ON"
      data-screen-layer-order="ABOVE_INDICATORS"
      data-screen-source="PROCEDURAL_SVG_SINGLE_HUNG"
      data-frame-color={face}
      data-screen-frame-color={face}
    >
      <defs>
        <pattern
          id={patternId}
          width={SCREEN_PATTERN_PX}
          height={SCREEN_PATTERN_PX}
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 0 3.5 H 7 M 3.5 0 V 7"
            fill="none"
            stroke={SCREEN_THREAD_COLOR}
            strokeWidth={SCREEN_STROKE_PX}
            strokeOpacity={SCREEN_OPACITY}
            shapeRendering="crispEdges"
          />
        </pattern>
        {panels.map((panel, index) => (
          <clipPath id={`${prefix}-panel-${index}-clip`} key={`clip-${index}`}>
            <rect {...panel.outer} />
          </clipPath>
        ))}
      </defs>

      {panels.map((panel, index) => {
        const { outer, mesh, scaleX, scaleY } = panel;
        const outerRight = outer.x + outer.width;
        const outerBottom = outer.y + outer.height;
        const latchY = outerBottom - 22 * scaleY;
        const strokeScale = Math.min(scaleX, scaleY);

        return (
          <g
            key={`screen-${index}`}
            clipPath={`url(#${prefix}-panel-${index}-clip)`}
            data-screen-panel={index}
            data-screen-panel-role="X_ONLY"
            data-screen-style="SINGLE_HUNG_FINE_MESH_FULL_WIDTH_THIN_EQUAL_RAILS"
          >
            <rect
              {...mesh}
              fill={`url(#${patternId})`}
              data-screen-part="MESH"
              data-screen-thread-color={SCREEN_THREAD_COLOR}
              data-screen-pattern-px={SCREEN_PATTERN_PX}
              data-screen-opacity={SCREEN_OPACITY}
            />
            <path
              d={screenRing(outer, mesh)}
              fill={face}
              fillRule="evenodd"
              clipRule="evenodd"
              data-screen-part="FRAME_FULL_WIDTH_THIN_EQUAL_RAILS"
            />
            <rect
              x={outer.x + scaleX}
              y={outer.y + scaleY}
              width={outer.width - 2 * scaleX}
              height={outer.height - 2 * scaleY}
              fill="none"
              stroke={edge}
              strokeWidth={2 * strokeScale}
              opacity={0.62}
            />
            <rect
              {...mesh}
              fill="none"
              stroke={shadow}
              strokeWidth={2 * strokeScale}
              opacity={0.72}
            />
            <g
              fill={face}
              stroke={edge}
              strokeWidth={strokeScale}
              data-screen-part="LATCHES"
            >
              <path
                d={`M ${outer.x + 18 * scaleX} ${latchY} h ${24 * scaleX} v ${10 * scaleY} h ${-7 * scaleX} v ${-4 * scaleY} h ${-17 * scaleX} z`}
              />
              <path
                d={`M ${outerRight - 42 * scaleX} ${latchY} h ${24 * scaleX} v ${10 * scaleY} h ${-17 * scaleX} v ${4 * scaleY} h ${-7 * scaleX} z`}
              />
            </g>
          </g>
        );
      })}
    </g>
  );
}
