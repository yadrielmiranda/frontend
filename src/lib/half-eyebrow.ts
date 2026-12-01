export function halfEyebrowHeightError(
  shape: string | undefined,
  heightLeft: number,
  heightRight: number,
): string | null {
  if (!(heightLeft > 0 && heightRight > 0)) return null;
  if (shape === "HALF_EYEBROW_LEFT" && heightLeft >= heightRight) {
    return "For Half Eyebrow (Left), Height Left must be less than Height Right.";
  }
  if (shape === "HALF_EYEBROW_RIGHT" && heightRight >= heightLeft) {
    return "For Half Eyebrow (Right), Height Right must be less than Height Left.";
  }
  return null;
}
