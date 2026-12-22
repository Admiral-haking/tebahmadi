import { afterEach, expect, it, vi } from "vitest";
import type { RuntimeCounters } from "./metrics-aggregate";
import { startRuntimeMetrics } from "./runtime-metrics";

vi.mock("node:perf_hooks", () => ({
  performance: { now: () => 100, eventLoopUtilization: () => ({ utilization: 0.2 }) },
  monitorEventLoopDelay: () => ({
    enable() {}, reset() {}, count: 1, max: 20_000_000, percentile: () => 20_000_000,
  }),
  PerformanceObserver: class { observe() {} },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  delete (globalThis as typeof globalThis & { __tebRuntimeMetrics?: unknown }).__tebRuntimeMetrics;
});

it("logs complete nested Mongo summaries as structured private metrics", () => {
  vi.stubEnv("STORE_RUNTIME_METRICS", "1");
  let tick: (() => void) | undefined;
  vi.spyOn(globalThis, "setInterval").mockImplementation(((callback: () => void) => {
    tick = callback;
    return { unref() {} };
  }) as unknown as typeof setInterval);
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  startRuntimeMetrics();
  const state = (globalThis as typeof globalThis & {
    __tebRuntimeMetrics: { counters: RuntimeCounters };
  }).__tebRuntimeMetrics;
  state.counters.command("find", 4, false);
  state.counters.command("private command", 8, false);
  state.counters.pool(2, false);
  tick!();
  const [label, payload] = log.mock.calls[0];
  expect(label).toBe("[store-runtime]");
  const summary = JSON.parse(payload as string);
  expect(summary.mongo.commands.find).toMatchObject({ count: 1, p95UpperMs: 5 });
  expect(summary.mongo.pool).toMatchObject({ count: 1, p95UpperMs: 5 });
  expect(payload).not.toContain("private command");
});
