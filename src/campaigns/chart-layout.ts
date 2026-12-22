export function chartLayout(values: number[]) {
  const clean = values.map(value => Number.isFinite(value) ? value : 0);
  const min = Math.min(0, ...clean), max = Math.max(0, ...clean);
  const top = 12, bottom = 164, range = max - min || 1;
  const y = (value: number) => bottom - (value - min) / range * (bottom - top);
  const zero = y(0), step = 720 / Math.max(1, clean.length), width = step * 0.72;
  return { zero, bars: clean.map((value, i) => ({
    x: 20 + i * step + (step - width) / 2, y: Math.min(zero, y(value)), width,
    height: Math.abs(y(value) - zero), negative: value < 0,
  })) };
}
