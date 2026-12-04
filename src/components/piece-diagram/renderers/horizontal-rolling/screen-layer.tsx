import React from "react";

import { shadeDoorColor } from "../door-finish";
import { normalizeMovementIndicatorColor } from "./movement-indicators";

export interface HorizontalRollingScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type PullTabMount = {
  side: "left" | "right" | "bottom";
  unitsPerInch: number;
};

export interface HorizontalRollingScreenPanelGeometry {
  outer: HorizontalRollingScreenRect;
  mesh: HorizontalRollingScreenRect;
  scaleX: number;
  scaleY: number;
  pullTabs?: PullTabMount;
}

const SCREEN_THREAD_COLOR = "#000000";
const SCREEN_TILE_UNITS = 7;
const MESH_PITCH_PX = 2.7;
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

function ScreenPullTabs({ mesh, side, unitsPerInch, face, edge }: PullTabMount & {
  mesh: HorizontalRollingScreenRect; face: string; edge: string;
}) {
  const bottomMount = side === "bottom";
  const edgeLength = bottomMount ? mesh.width : mesh.height;
  const meshDepth = bottomMount ? mesh.height : mesh.width;
  const size = Math.min(unitsPerInch, meshDepth / 2, edgeLength / 4);
  const right = mesh.x + mesh.width;
  const bottom = mesh.y + mesh.height;
  const jambX = side === "left" ? mesh.x : right;
  const jambScaleX = side === "left" ? size : -size;
  // The mounting tongue sits on the rail and the open loop projects into the mesh.
  const transforms = bottomMount ? [
    `translate(${mesh.x} ${bottom}) scale(${size} ${size}) rotate(-90)`,
    `translate(${right} ${bottom}) scale(${-size} ${size}) rotate(-90)`,
  ] : [
    `translate(${jambX} ${mesh.y}) scale(${jambScaleX} ${size})`,
    `translate(${jambX} ${bottom}) scale(${jambScaleX} ${-size})`,
  ];
  const outline = [
    "M -0.17 -0.06 H 0.88 Q 1.19 -0.06 1.19 0.25 V 1.16",
    "Q 1.19 1.40 0.95 1.40 H 0.19 Q -0.05 1.40 -0.05 1.16 V 0.29 H -0.17 Z",
    "M 0.16 0.25 H 0.86 Q 1.01 0.25 1.01 0.40 V 1.13",
    "Q 1.01 1.23 0.91 1.23 H 0.26 Q 0.16 1.23 0.16 1.13 Z",
  ].join(" ");
  return (
    <g data-screen-part={bottomMount ? "BOTTOM_PULL_TABS" : "SIDE_PULL_TABS"}
      fill={bottomMount ? shadeDoorColor(face, 0.36) : face}
      stroke={edge} strokeWidth={bottomMount ? 0.09 : 0.035} strokeLinejoin="round">
      {transforms.map((transform, index) => (
        <path key={index} data-screen-part="PULL_TAB" d={outline} fillRule="evenodd" transform={transform} />
      ))}
    </g>
  );
}

/** Draws an exterior screen over each supplied operable panel. */
export function HorizontalRollingScreenLayer({
  panels,
  frameColorHex,
  idNamespace,
  meshUnitsPerPixel,
}: {
  panels: readonly HorizontalRollingScreenPanelGeometry[];
  frameColorHex: string;
  idNamespace: string;
  meshUnitsPerPixel?: number;
}): React.ReactElement {
  const face = normalizeMovementIndicatorColor(frameColorHex);
  const shadow = shadeDoorColor(face, -0.28);
  const edge = shadeDoorColor(face, -0.38);
  const prefix = safeId(idNamespace);
  const patternId = `${prefix}-mesh`;
  // Keep the threads resolvable when the preview fits a different window or viewport.
  const tileSize = meshUnitsPerPixel === undefined ? SCREEN_TILE_UNITS : MESH_PITCH_PX * meshUnitsPerPixel;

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
          width={tileSize}
          height={tileSize}
          viewBox={meshUnitsPerPixel === undefined ? undefined : `0 0 ${SCREEN_TILE_UNITS} ${SCREEN_TILE_UNITS}`}
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 0 3.5 H 7 M 3.5 0 V 7"
            fill="none"
            stroke={SCREEN_THREAD_COLOR}
            strokeWidth={1}
            strokeOpacity={SCREEN_OPACITY}
            shapeRendering={meshUnitsPerPixel === undefined ? "crispEdges" : "geometricPrecision"}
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
              data-screen-pattern-px={meshUnitsPerPixel === undefined ? SCREEN_TILE_UNITS : MESH_PITCH_PX}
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
            {panel.pullTabs ? (
              <ScreenPullTabs mesh={mesh} {...panel.pullTabs} face={face} edge={edge} />
            ) : (
              <g fill={face} stroke={edge} strokeWidth={strokeScale} data-screen-part="LATCHES">
                <path
                  d={`M ${outer.x + 18 * scaleX} ${latchY} h ${24 * scaleX} v ${10 * scaleY} h ${-7 * scaleX} v ${-4 * scaleY} h ${-17 * scaleX} z`}
                />
                <path
                  d={`M ${outerRight - 42 * scaleX} ${latchY} h ${24 * scaleX} v ${10 * scaleY} h ${-17 * scaleX} v ${4 * scaleY} h ${-7 * scaleX} z`}
                />
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}
