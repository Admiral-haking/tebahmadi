export type RefundPart = { line: number | "shipping"; amount: number };

export function allocateRefund(
  parts: RefundPart[], receipt: number,
  lines: {lineTotal:number}[], shipping: number,
  previous: Record<string,number> = {},
) {
  for (const [key, amount] of Object.entries(previous)) {
    const cap = key === "shipping" ? shipping :
      /^(0|[1-9]\d*)$/.test(key) ? lines[Number(key)]?.lineTotal : undefined;
    if (!Number.isSafeInteger(cap) || !Number.isSafeInteger(amount) ||
        amount < 0 || amount > cap!) throw Error("INVALID_ALLOCATION");
  }
  const totals = {...previous};
  const seen = new Set<number|string>();
  let sum = 0;
  for (const {line, amount} of parts) {
    if (line !== "shipping" && (!Number.isSafeInteger(line) || line < 0)) throw Error("INVALID_ALLOCATION");
    const cap = line === "shipping" ? shipping : lines[line]?.lineTotal;
    if (!Number.isSafeInteger(cap) || !Number.isSafeInteger(amount) || amount <= 0 ||
        seen.has(line) || (totals[line] ?? 0) + amount > cap)
      throw Error("INVALID_ALLOCATION");
    totals[line] = (totals[line] ?? 0) + amount;
    sum += amount;
    seen.add(line);
  }
  if (!Number.isSafeInteger(sum) || sum !== receipt) throw Error("INVALID_ALLOCATION");
  return totals;
}
