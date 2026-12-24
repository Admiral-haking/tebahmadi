import { monitorEventLoopDelay, performance, PerformanceObserver } from "node:perf_hooks";
import type { mongo } from "mongoose";
import { RuntimeCounters } from "./metrics-aggregate";

type State = { counters: RuntimeCounters; clients: WeakSet<object>; running: boolean };
function state(): State {
  const global = globalThis as typeof globalThis & { __tebRuntimeMetrics?: State };
  return global.__tebRuntimeMetrics ??= { counters: new RuntimeCounters(), clients: new WeakSet(), running: false };
}

// Only names and durations are retained. Commands, addresses and replies are never logged.
export function attachMongoMetrics(client: mongo.MongoClient, counters = state().counters) {
  const current = state();
  if (current.clients.has(client)) return;
  current.clients.add(client);
  client.on("commandSucceeded", event => counters.command(event.commandName, event.duration, false));
  client.on("commandFailed", event => counters.command(event.commandName, event.duration, true));
  client.on("connectionCheckedOut", event => counters.pool(event.durationMS, false));
  client.on("connectionCheckOutFailed", event => counters.pool(event.durationMS, true));
}

export function startRuntimeMetrics() {
  if (process.env.STORE_RUNTIME_METRICS !== "1") return;
  const current = state();
  if (current.running) return;
  current.running = true;
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  let gcCount = 0, gcMs = 0;
  const gc = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) { gcCount++; gcMs += entry.duration; }
  });
  gc.observe({ entryTypes: ["gc"] });
  let previousCPU = process.cpuUsage(), previousTime = performance.now();
  let previousLoop = performance.eventLoopUtilization();
  const timer = setInterval(() => {
    const now = performance.now(), cpu = process.cpuUsage(previousCPU), elapsed = now - previousTime;
    const utilization = performance.eventLoopUtilization(previousLoop).utilization;
    const memory = process.memoryUsage();
    const eventLoopP95Ms = loop.count ? Math.round(loop.percentile(95) / 1e4) / 100 : null;
    const eventLoopP99Ms = loop.count >= 100 ? Math.round(loop.percentile(99) / 1e4) / 100 : null;
    const eventLoopMaxMs = loop.count ? Math.round(loop.max / 1e4) / 100 : null;
    console.info("[store-runtime]", JSON.stringify({
      pid: process.pid, intervalMs: Math.round(elapsed),
      cpuPercent: elapsed > 0 ? Math.round((cpu.user + cpu.system) / (elapsed * 10) * 100) / 100 : null,
      eventLoopUtilization: Math.round(utilization * 1000) / 1000, eventLoopP95Ms, eventLoopP99Ms, eventLoopMaxMs,
      rssMiB: Math.round(memory.rss / 1048576), heapUsedMiB: Math.round(memory.heapUsed / 1048576),
      gcCount, gcMs: Math.round(gcMs), mongo: current.counters.drain(),
    }));
    previousCPU = process.cpuUsage(); previousTime = now;
    previousLoop = performance.eventLoopUtilization();
    gcCount = 0; gcMs = 0; loop.reset();
  }, 60_000);
  timer.unref();
}
