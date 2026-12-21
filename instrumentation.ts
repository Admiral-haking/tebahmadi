export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.STORE_RUNTIME_METRICS === "1") {
    try {
      const { startRuntimeMetrics } = await import("./src/observability/runtime-metrics");
      startRuntimeMetrics();
    } catch {
      console.warn("[store-runtime] process monitoring unavailable");
    }
  }
}
