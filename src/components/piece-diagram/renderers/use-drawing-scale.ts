"use client";

import { useLayoutEffect, useState } from "react";

/** Converts a representative profile width in CSS pixels to SVG user units. */
export function useDrawingScale(viewBox: string, longestSide: number) {
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  const [unitsPerPixel, setUnitsPerPixel] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!svg) return;
    const measure = () => {
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      // xMidYMid meet gives both axes the same scale.
      const scale = Math.hypot(matrix.a, matrix.b);
      if (Number.isFinite(scale) && scale > 0) setUnitsPerPixel(1 / scale);
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [svg, viewBox]);
  // Server markup previews the unit with its longest side at 180 CSS pixels.
  return { svgRef: setSvg, unitsPerPixel: unitsPerPixel ?? longestSide / 180 };
}
