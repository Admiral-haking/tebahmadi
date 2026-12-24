import { chromium } from "@playwright/test";

const origin = new URL(process.env.PERF_ORIGIN ?? "http://127.0.0.1:3198");
if (!["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) || origin.protocol !== "http:")
  throw Error("Use an isolated loopback HTTP server.");
const rounds = Number(process.env.PERF_ROUNDS ?? 3);
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) throw Error("Invalid PERF_ROUNDS");
const routes = ["/", "/store", "/product/e2e-herbal", "/cart", "/yalda"];
const browser = await chromium.launch({ executablePath: process.env.E2E_CHROME_PATH || undefined });
const samples = Object.fromEntries(routes.map(route => [route, []]));
try {
  for (let round = 0; round < rounds; round++) for (const route of routes) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    await context.route("**/*", request => new URL(request.request().url()).origin === origin.origin
      ? request.continue() : request.abort());
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__perf = { lcp: null, cls: 0 };
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) window.__perf.lcp = entry.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        let start = 0, last = 0, value = 0;
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (entry.hadRecentInput) continue;
            if (entry.startTime - last > 1000 || entry.startTime - start > 5000) {
              start = entry.startTime; value = 0;
            }
            last = entry.startTime; value += entry.value;
            window.__perf.cls = Math.max(window.__perf.cls, value);
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch { /* unsupported browser metric stays null or zero */ }
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    const types = new Map();
    const bytes = { script: 0, stylesheet: 0, image: 0 };
    cdp.on("Network.responseReceived", event => types.set(event.requestId, event.type.toLowerCase()));
    cdp.on("Network.loadingFinished", event => {
      const type = types.get(event.requestId);
      if (type in bytes) bytes[type] += event.encodedDataLength;
    });
    const response = await page.goto(origin.origin + route, { waitUntil: "load", timeout: 30000 });
    await page.waitForTimeout(800);
    const timing = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      return { ttfb: Math.round(nav.responseStart), lcp: window.__perf.lcp === null ? null : Math.round(window.__perf.lcp),
        cls: Number(window.__perf.cls.toFixed(4)) };
    });
    samples[route].push({ status: response?.status(), ...timing, ...bytes });
    await context.close();
  }
  console.log(JSON.stringify({ rounds, viewport: "390x844", observationMs: 800, samples }, null, 2));
} finally { await browser.close(); }
