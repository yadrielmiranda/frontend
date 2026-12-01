export function shadeDoorColor(color: string, amount: number): string {
  const target = amount < 0 ? 0 : 255;
  const channels = [1, 3, 5].map(start => {
    const channel = parseInt(color.slice(start, start + 2), 16);
    const shaded = Math.round(channel + (target - channel) * Math.abs(amount));
    return shaded.toString(16).padStart(2, "0");
  });
  return `#${channels.join("").toUpperCase()}`;
}

// Narrow reveals and hardware edges use these contrasts against the selected finish.
export function doorFinish(color: string) {
  return (whiteSample: string, amount: number) => color === "#FFFFFF" ? whiteSample : shadeDoorColor(color, amount);
}
