import React from "react";
import { shadeDoorColor } from "../door-finish";

export type FrenchDoorLeverModel = "summit" | "aria" | "acacia";

type LeverHandleProps = {
  x: number;
  y: number;
  scale: number;
  glassSide: "left" | "right";
  model: FrenchDoorLeverModel;
  color: string;
  keyed: boolean;
};

// Exterior elevation in millimeters. The spindle is the origin on the 222 × 30 mm plate.
const grips = {
  summit: {
    outline: "M0 -7 C22 -8 34 0 52 -1 C72 -2 88 -10 104 -8 Q114 -7 112 -1 C108 7 75 15 55 15 C31 15 20 8 0 8 Z",
    highlight: "M8 -4 C29 -4 40 4 56 2 C77 0 92 -7 105 -5",
  },
  aria: {
    outline: "M0 -8 L28 -7 L108 -4 Q114 -4 113 1 L111 5 L29 9 L0 9 Z",
    highlight: "M7 -5 L28 -4 L109 -2",
  },
  acacia: {
    outline: "M-4 -7 L0 -9 H109 L111 -7 V7 L109 9 H0 L-4 6 Z",
    highlight: "M0 -6 H108",
  },
} satisfies Record<FrenchDoorLeverModel, { outline: string; highlight: string }>;

export function FrenchDoorLeverHandle({ x, y, scale, glassSide, model, color, keyed }: LeverHandleProps) {
  const units = scale / 25.4;
  const edge = shadeDoorColor(color, -0.55);
  const highlight = shadeDoorColor(color, 0.44);
  const grip = grips[model];

  return <g data-part="lever-handle" data-model={model} data-keyed={keyed} data-finish-color={color}
    transform={`translate(${x} ${y}) scale(${glassSide === "left" ? -units : units} ${units})`}>
    <rect x="-15" y="-80" width="30" height="222" rx="1.5" fill={color} stroke={edge} strokeWidth="1.6" />
    <path d="M-13 -78 H13" fill="none" stroke={highlight} strokeWidth="1.3" />
    <circle cx="0" cy="-60" r="1.9" fill={edge} />
    <circle cx="0" cy="122" r="1.9" fill={edge} />
    {keyed && <g transform="translate(0 92)" data-part="lever-cylinder">
      <path d="M-4.8 6.8 A8.3 8.3 0 1 1 4.8 6.8 V16 Q4.8 20 0 20 Q-4.8 20 -4.8 16 Z"
        fill={shadeDoorColor(color, 0.21)} stroke={edge} strokeWidth="1.5" />
      <circle r="5.5" fill={color} stroke={edge} strokeWidth="1" />
      <path d="M-1 -3 L1.1 -2 L0 0.1 L1 1.7 L-0.8 3" fill="none" stroke="#272522" strokeWidth="1.8" />
    </g>}
    {model === "acacia"
      ? <rect x="-10" y="-10" width="20" height="20" rx="2" fill={color} stroke={edge} strokeWidth="1.7" />
      : <circle r="11" fill={color} stroke={edge} strokeWidth="1.7" />}
    <path d={grip.outline} transform="translate(0 2)" fill="#000" opacity=".22" />
    <path d={grip.outline} fill={color} stroke={edge} strokeWidth="2.1" strokeLinejoin="round" />
    <path d={grip.highlight} fill="none" stroke={highlight} strokeWidth="1.7" strokeLinecap="round" />
  </g>;
}
