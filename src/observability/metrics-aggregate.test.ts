import { expect, it } from "vitest";
import { RuntimeCounters } from "./metrics-aggregate";

it("summarizes bounded Mongo timings without retaining commands or arbitrary labels", () => {
  const counters = new RuntimeCounters();
  for (let i = 0; i < 19; i++) counters.command("find", 3, false);
  counters.command("find", 800, true);
  counters.command("private customer query", 20, false);
  counters.pool(120, false);
  expect(counters.drain()).toEqual({
    commands: { find: { count: 20, failures: 1, maxMs: 800, p50UpperMs: 5, p75UpperMs: 5, p90UpperMs: 5, p95UpperMs: 5, p99UpperMs: null } },
    pool: { count: 1, failures: 0, maxMs: 120, p50UpperMs: 250, p75UpperMs: 250, p90UpperMs: 250, p95UpperMs: 250, p99UpperMs: null },
  });
  expect(counters.drain()).toEqual({ commands: {}, pool: { count: 0, failures: 0, maxMs: 0, p50UpperMs: null, p75UpperMs: null, p90UpperMs: null, p95UpperMs: null, p99UpperMs: null } });
});

it("ignores invalid durations and reports overflow without an invented percentile", () => {
  const counters = new RuntimeCounters();
  counters.pool(-1, false); counters.pool(NaN, false); counters.pool(9000, true);
  expect(counters.drain().pool).toEqual({ count: 1, failures: 1, maxMs: 9000, p50UpperMs: null, p75UpperMs: null, p90UpperMs: null, p95UpperMs: null, p99UpperMs: null });
});

it("reports p99 only with enough samples", () => {
  const counters = new RuntimeCounters();
  for (let i = 0; i < 99; i++) counters.pool(4, false);
  counters.pool(120, false);
  expect(counters.drain().pool).toMatchObject({ count: 100, p99UpperMs: 5 });
});
