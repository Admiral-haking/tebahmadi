type Phase =
  | "mongo.connect"
  | "cache.read"
  | "cache.loader"
  | "metadata"
  | "checkout.products"
  | "checkout.shipping"
  | "checkout.campaign"
  | "tapin.request"
  | "telegram.request"
  | "payment.verify";
export async function timed<T>(
  phase: Phase,
  work: () => Promise<T>,
): Promise<T> {
  if (process.env.STORE_TIMING !== "1") return work();
  const start = performance.now();
  let success = false;
  try {
    const result = await work();
    success = true;
    return result;
  } finally {
    const elapsedMs = Math.round(performance.now() - start);
    if (!success || elapsedMs >= 100 || Math.random() < 0.02)
      console.info("[store-timing]", {
        phase,
        elapsedMs,
        success,
        rssMiB: Math.round(process.memoryUsage().rss / 1048576),
      });
  }
}
