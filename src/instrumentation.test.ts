import { afterEach, expect, it, vi } from "vitest";
import { register } from "./instrumentation";
import { startRuntimeMetrics } from "./observability/runtime-metrics";

vi.mock("./observability/runtime-metrics", () => ({ startRuntimeMetrics: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  delete (globalThis as typeof globalThis & { __syncRejectionGuard?: boolean }).__syncRejectionGuard;
});

it("starts private runtime metrics once in the Node server when enabled", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("STORE_RUNTIME_METRICS", "1");
  vi.spyOn(process, "on").mockImplementation(() => process);
  await register();
  await register();
  expect(startRuntimeMetrics).toHaveBeenCalledTimes(1);
});

it("does not start runtime metrics when disabled or in the edge runtime", async () => {
  vi.spyOn(process, "on").mockImplementation(() => process);
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("STORE_RUNTIME_METRICS", "0");
  await register();
  delete (globalThis as typeof globalThis & { __syncRejectionGuard?: boolean }).__syncRejectionGuard;
  vi.stubEnv("NEXT_RUNTIME", "edge");
  vi.stubEnv("STORE_RUNTIME_METRICS", "1");
  await register();
  expect(startRuntimeMetrics).not.toHaveBeenCalled();
});
