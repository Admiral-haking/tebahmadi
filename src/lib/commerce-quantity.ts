export function convertQuantity(value: number, fromUnit: string | undefined, toUnit: string | undefined): number {
  if (!fromUnit || !toUnit || fromUnit === toUnit) {
    return value;
  }

  const weightUnits = new Set(['g', 'kg']);
  const volumeUnits = new Set(['ml', 'l']);

  if (weightUnits.has(fromUnit) && weightUnits.has(toUnit)) {
    if (fromUnit === 'kg' && toUnit === 'g') {
      return value * 1000;
    }
    if (fromUnit === 'g' && toUnit === 'kg') {
      return value / 1000;
    }
  }

  if (volumeUnits.has(fromUnit) && volumeUnits.has(toUnit)) {
    if (fromUnit === 'l' && toUnit === 'ml') {
      return value * 1000;
    }
    if (fromUnit === 'ml' && toUnit === 'l') {
      return value / 1000;
    }
  }

  throw new Error(`Unsupported unit conversion from ${fromUnit} to ${toUnit}`);
}
