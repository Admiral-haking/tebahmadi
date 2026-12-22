import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { guardPublicWrite, isAllowedPublicOrigin } from "./public-write-guard";

it("rejects cross-site and malformed origins while allowing same-origin requests", () => {
  const make = (headers: Record<string, string>) => new NextRequest("https://store.test/api", { method: "POST", headers });
  vi.stubEnv("APP_BASE_URL", "https://store.test");
  try {
    expect(isAllowedPublicOrigin(make({ origin: "https://store.test" }))).toBe(true);
    expect(isAllowedPublicOrigin(make({ origin: "null" }))).toBe(false);
    expect(isAllowedPublicOrigin(make({ origin: "https://other.test" }))).toBe(false);
    expect(isAllowedPublicOrigin(make({ "sec-fetch-site": "cross-site" }))).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});

it("bounds in-memory rate-limit buckets even when client addresses vary", () => {
  for (let i = 0; i < 2000; i++) {
    const request = new NextRequest("https://store.test/api", { method: "POST",
      headers: { "x-forwarded-for": "198.51.100." + i } });
    expect(guardPublicWrite(request, "bounded-test")).toBeNull();
  }
  const overflow = new NextRequest("https://store.test/api", { method: "POST",
    headers: { "x-forwarded-for": "203.0.113.1" } });
  expect(guardPublicWrite(overflow, "bounded-test")?.status).toBe(429);
});
