import React from "react";

/** The structural references are photographed in white. Replace the lit metal
 * with the catalog finish while retaining the darker profile and gasket lines. */
export function CatalogFrameFilter({ id, frameColorHex }: { id: string; frameColorHex: string }) {
  return (
    <filter id={id} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
      <feColorMatrix in="SourceGraphic" type="luminanceToAlpha" />
      <feComponentTransfer result="litMetal">
        <feFuncA type="table" tableValues="0 0 0 0 0 0 0 0 0.65 1 1 1" />
      </feComponentTransfer>
      <feFlood floodColor={frameColorHex} />
      <feComposite in2="litMetal" operator="in" />
      <feComposite in2="SourceGraphic" operator="atop" />
    </filter>
  );
}
