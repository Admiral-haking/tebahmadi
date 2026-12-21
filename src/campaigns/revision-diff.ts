type Change = { path: string; before: string; after: string };
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object";
function display(value: unknown) {
  if (value === undefined) return "—";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 200 ? text.slice(0, 200) + "…" : text;
}

// Configuration snapshots are JSON values. Keep comparisons bounded for large campaigns.
export function revisionDiff(before: unknown, after: unknown, limit = 100) {
  const changes: Change[] = [];
  let truncated = false;
  const maximum = Math.max(1, Math.min(1000, Math.floor(limit) || 1));
  function visit(a: unknown, b: unknown, path: string, depth: number) {
    if (Object.is(a, b) || truncated) return;
    if (object(a) && object(b) && Array.isArray(a) === Array.isArray(b) && depth < 32) {
      const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])]
        .sort(Array.isArray(a) ? (x, y) => Number(x) - Number(y) : undefined);
      for (const key of keys) visit(a[key], b[key], path ? path + "." + key : key, depth + 1);
      return;
    }
    if (changes.length >= maximum) { truncated = true; return; }
    changes.push({ path: path || "—", before: display(a), after: display(b) });
  }
  visit(before, after, "", 0);
  return { changes, truncated };
}
