const bounds = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000] as const;
const allowedCommands = new Set(["find", "aggregate", "count", "distinct", "insert", "update", "delete", "findandmodify",
  "committransaction", "aborttransaction", "createindexes", "bulkwrite", "getmore"]);
type Summary = { count: number; failures: number; maxMs: number; p50UpperMs: number | null;
  p75UpperMs: number | null; p90UpperMs: number | null; p95UpperMs: number | null; p99UpperMs: number | null };

class Histogram {
  private bins = Array<number>(bounds.length + 1).fill(0);
  private count = 0;
  private failures = 0;
  private maxMs = 0;
  record(ms: number, failed: boolean) {
    if (!Number.isFinite(ms) || ms < 0) return;
    const bucket = bounds.findIndex(bound => ms <= bound);
    this.bins[bucket < 0 ? bounds.length : bucket]++;
    this.count++; if (failed) this.failures++;
    this.maxMs = Math.max(this.maxMs, ms);
  }
  private percentile(fraction: number, minimum = 1): number | null {
    if (this.count < minimum) return null;
    let seen = 0;
    for (let i = 0; i < this.bins.length; i++) {
      seen += this.bins[i];
      if (seen >= Math.ceil(this.count * fraction)) return bounds[i] ?? null;
    }
    return null;
  }
  summary(): Summary {
    return { count: this.count, failures: this.failures, maxMs: this.maxMs,
      p50UpperMs: this.percentile(0.5), p75UpperMs: this.percentile(0.75), p90UpperMs: this.percentile(0.9),
      p95UpperMs: this.percentile(0.95), p99UpperMs: this.percentile(0.99, 100) };
  }
}

export class RuntimeCounters {
  private commands = new Map<string, Histogram>();
  private poolWait = new Histogram();
  command(name: string, ms: number, failed: boolean) {
    const key = name.toLowerCase();
    if (!allowedCommands.has(key)) return;
    if (!this.commands.has(key)) {
      this.commands.set(key, new Histogram());
    }
    this.commands.get(key)!.record(ms, failed);
  }
  pool(ms: number, failed: boolean) { this.poolWait.record(ms, failed); }
  drain() {
    const result = { commands: Object.fromEntries([...this.commands].map(([key, value]) => [key, value.summary()])),
      pool: this.poolWait.summary() };
    this.commands.clear(); this.poolWait = new Histogram();
    return result;
  }
}
