import type { FixedWindowShape } from "./fixed-window-shape-diagram";

type Point = readonly [number, number];
type ArchPeak = "LEFT" | "CENTER" | "RIGHT";
type Bounds = { x: number; y: number; width: number; height: number };

interface FixedWindowGeometry {
  path: string;
  center: { x: number; y: number };
  glassBounds: (face: number, verticalFace: number) => Bounds | null;
}

// The fixed-unit indicator sits at the area centroid, including on handed shapes.
function centroid(points: Point[]): FixedWindowGeometry["center"] {
  let twiceArea = 0;
  let xMoment = 0;
  let yMoment = 0;
  let previous = points[points.length - 1]!;
  for (const current of points) {
    const cross = previous[0] * current[1] - current[0] * previous[1];
    twiceArea += cross;
    xMoment += (previous[0] + current[0]) * cross;
    yMoment += (previous[1] + current[1]) * cross;
    previous = current;
  }
  return { x: xMoment / (3 * twiceArea), y: yMoment / (3 * twiceArea) };
}

function polygon(points: Point[], yScale: number): FixedWindowGeometry {
  const path = `M ${points.map(([x, y]) => `${x} ${y * yScale}`).join(" L ")} Z`;
  return { path, center: centroid(points), glassBounds: (face, vertical) => insetBounds(points, face, vertical) };
}

// Intersect the inward-facing half-planes. Clipping also handles a short edge
// disappearing completely when its neighboring rails meet at an acute angle.
function insetBounds(points: Point[], face: number, vertical: number): Bounds | null {
  const scale = face / vertical;
  const boundary: Point[] = points.map(([x, y]) => [x, y * scale]);
  let region = boundary;
  let a = boundary[boundary.length - 1]!;
  for (const b of boundary) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    if (length > 0) {
      const distance = ([x, y]: Point) => (dx * (y - a[1]) - dy * (x - a[0])) / length - face;
      const clipped: Point[] = [];
      let from = region[region.length - 1]!;
      let d0 = distance(from);
      for (const to of region) {
        const d1 = distance(to);
        if ((d0 < 0) !== (d1 < 0)) {
          const t = d0 / (d0 - d1);
          clipped.push([from[0] + t * (to[0] - from[0]), from[1] + t * (to[1] - from[1])]);
        }
        if (d1 >= 0) clipped.push(to);
        from = to;
        d0 = d1;
      }
      if (clipped.length < 3) return null;
      region = clipped;
    }
    a = b;
  }
  const xs = region.map(point => point[0]), ys = region.map(point => point[1] / scale);
  const x = Math.min(...xs), y = Math.min(...ys);
  const width = Math.max(...xs) - x, height = Math.max(...ys) - y;
  return width > 1e-8 && height > 1e-8 ? { x, y, width, height } : null;
}

function arch(
  width: number,
  height: number,
  rise: number,
  peak: ArchPeak,
  yScale: number,
  segmental = false,
): FixedWindowGeometry {
  if (rise === 0) return polygon([[0, height], [0, 0], [width, 0], [width, height]], yScale);

  const halfSpan = peak === "CENTER" ? width / 2 : width;
  // For a segmental head, use the circle through the crown and both spring points.
  // Beyond a semicircle that arc would overhang the specified width. A half ellipse
  // retains both the width and the entered rise in that case.
  const circularSegment = segmental && rise < halfSpan;
  const radiusX = circularSegment ? (halfSpan ** 2 + rise ** 2) / (2 * rise) : halfSpan;
  const radiusY = circularSegment ? radiusX : rise;
  const leftSpring = peak === "LEFT" ? 0 : rise;
  const rightSpring = peak === "RIGHT" ? 0 : rise;
  const base = height * yScale;
  const path = `M 0 ${base} L 0 ${leftSpring * yScale} A ${radiusX} ${radiusY * yScale} 0 0 1 ${width} ${rightSpring * yScale} L ${width} ${base} Z`;

  // Only the label and grid layout use samples. The visible contour is the exact SVG arc.
  const angle = Math.asin(halfSpan / radiusX);
  const startAngle = peak === "LEFT" ? 0 : -angle;
  const endAngle = peak === "RIGHT" ? 0 : angle;
  const peakX = peak === "LEFT" ? 0 : halfSpan;
  function sampleArc(count: number): Point[] {
    const points: Point[] = [[0, height], [0, leftSpring]];
    for (let index = 1; index < count; index++) {
      const t = startAngle + (endAngle - startAngle) * index / count;
      points.push([peakX + radiusX * Math.sin(t), 2 * radiusY * Math.sin(t / 2) ** 2]);
    }
    points.push([width, rightSpring], [width, height]);
    return points;
  }
  return {
    path,
    center: centroid(sampleArc(32)),
    glassBounds: (face, vertical) => insetBounds(sampleArc(128), face, vertical),
  };
}

/**
 * Outside face, in inches, viewed from the exterior. The optional vertical scale
 * normalizes the path for series with different jamb and head/sill sightlines.
 * The indicator center remains in the physical, unscaled coordinate space.
 */
export function fixedWindowGeometry(
  shape: FixedWindowShape,
  width: number,
  height: number,
  secondaryHeight?: number | null,
  yScale = 1,
): FixedWindowGeometry {
  const midX = width / 2;
  const midY = height / 2;
  const leg = secondaryHeight ?? 0;
  switch (shape) {
    case "PICTURE_WINDOW":
      return polygon([[0, height], [0, 0], [width, 0], [width, height]], yScale);
    case "PENTAGON_SYMMETRIC": {
      const spring = height - leg;
      return polygon([[0, height], [0, spring], [midX, 0], [width, spring], [width, height]], yScale);
    }
    case "TRAPEZOID_LEFT":
    case "TRAPEZOID_RIGHT": {
      const top = Math.max(height, leg);
      const left = shape === "TRAPEZOID_LEFT" ? height : leg;
      const right = shape === "TRAPEZOID_LEFT" ? leg : height;
      return polygon([[0, top], [0, top - left], [width, top - right], [width, top]], yScale);
    }
    case "TRIANGLE_90_LEFT":
    case "TRIANGLE_90_RIGHT": {
      const peakX = shape === "TRIANGLE_90_LEFT" ? 0 : width;
      return polygon([[0, height], [peakX, 0], [width, height]], yScale);
    }
    case "HEXAGON_SYMMETRIC":
      return polygon([
        [0, midY], [width / 4, 0], [3 * width / 4, 0],
        [width, midY], [3 * width / 4, height], [width / 4, height],
      ], yScale);
    case "OCTAGON_SYMMETRIC": {
      const cornerFraction = 1 - 1 / Math.SQRT2;
      const cutX = width * cornerFraction;
      const cutY = height * cornerFraction;
      return polygon([
        [0, cutY], [cutX, 0], [width - cutX, 0], [width, cutY],
        [width, height - cutY], [width - cutX, height], [cutX, height], [0, height - cutY],
      ], yScale);
    }
    case "CIRCLE": {
      const radiusY = midY * yScale;
      return {
        path: `M 0 ${radiusY} A ${midX} ${radiusY} 0 1 1 ${width} ${radiusY} A ${midX} ${radiusY} 0 1 1 0 ${radiusY} Z`,
        center: { x: midX, y: midY },
        glassBounds: (face, vertical) => width > 2 * face && height > 2 * vertical
          ? { x: face, y: vertical, width: width - 2 * face, height: height - 2 * vertical }
          : null,
      };
    }
    case "HALF_CIRCLE":
      return arch(width, height, height, "CENTER", yScale);
    case "QUARTER_CIRCLE":
      return arch(width, height, height, "LEFT", yScale);
    case "TOMBSTONE":
      return arch(width, height, Math.min(midX, height), "CENTER", yScale);
    case "HALF_TOMBSTONE_LEFT":
    case "HALF_TOMBSTONE_RIGHT":
      return arch(width, height, Math.min(width, height), shape === "HALF_TOMBSTONE_LEFT" ? "LEFT" : "RIGHT", yScale);
    case "FAN":
      return arch(width, height, height, "CENTER", yScale, true);
    case "HALF_FAN_LEFT":
    case "HALF_FAN_RIGHT":
      return arch(width, height, height, shape === "HALF_FAN_LEFT" ? "LEFT" : "RIGHT", yScale, true);
    case "EYEBROW":
      return arch(width, height, Math.max(0, height - leg), "CENTER", yScale, true);
    case "HALF_EYEBROW_LEFT":
    case "HALF_EYEBROW_RIGHT":
      // H1 is on the named (short) side; H2 is the height at the crown.
      return arch(width, leg, leg - height, shape === "HALF_EYEBROW_LEFT" ? "RIGHT" : "LEFT", yScale, true);
  }
}
