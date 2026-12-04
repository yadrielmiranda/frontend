import React from "react";
import type { GlassOverlayRect as Rect } from "./glass-appearance";

export const WINDOW_GLAZING_BEAD_WIDTH_IN = 0.95;

export function GlazingBead({ glass, bead, px, joint, closeBottom = false }: {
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
