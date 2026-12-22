import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

it("keeps campaign analytics fail-closed until explicitly enabled", async () => {
  vi.stubEnv("CAMPAIGN_EVENTS", "0");
  const { POST } = await import("./route");
  const response = await POST(
    new NextRequest("https://store.test/api/campaigns/yalda/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "landing_view" }),
    }),
    { params: Promise.resolve({ slug: "yalda" }) },
  );
  expect(response.status).toBe(404);
  vi.unstubAllEnvs();
});

it("rejects cross-site campaign event posts", async () => {
  vi.stubEnv("CAMPAIGN_EVENTS", "1");
  const { POST } = await import("./route");
  const response = await POST(
    new NextRequest("https://store.test/api/campaigns/yalda/events", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "cross-site",
      },
      body: JSON.stringify({ event: "landing_view" }),
    }),
    { params: Promise.resolve({ slug: "yalda" }) },
  );
  expect(response.status).toBe(403);
  vi.unstubAllEnvs();
});

it("rejects malformed or duplicate reward telemetry before database access", async () => {
  vi.stubEnv("CAMPAIGN_EVENTS", "1");
  const { POST } = await import("./route");
  const response = await POST(
    new NextRequest("https://store.test/api/campaigns/yalda/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "campaign_view", rewards: ["free", "free"] }),
    }),
    { params: Promise.resolve({ slug: "yalda" }) },
  );
  expect(response.status).toBe(400);
  vi.unstubAllEnvs();
});

it("rejects oversized streamed event bodies before parsing or database access", async () => {
  vi.stubEnv("CAMPAIGN_EVENTS", "1");
  try {
    const { POST } = await import("./route");
    const response = await POST(new NextRequest("https://store.test/api/campaigns/yalda/events", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: " ".repeat(5000) + JSON.stringify({ event: "invalid" }),
    }), { params: Promise.resolve({ slug: "yalda" }) });
    expect(response.status).toBe(413);
  } finally { vi.unstubAllEnvs(); }
});
