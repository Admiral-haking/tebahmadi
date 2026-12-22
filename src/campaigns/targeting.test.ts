import { describe, expect, it } from "vitest";
import { matchesTargeting, targetingSchema } from "./targeting";

const account = "0123456789abcdef01234567";
const category = "abcdef0123456789abcdef01";
const target = { accounts: [account], cohorts: ["returning" as const],
  skus: ["sku-a"], categories: [category] };

describe("campaign targeting", () => {
  it("accepts unrestricted legacy campaigns and rejects invalid or repeated identifiers", () => {
    expect(matchesTargeting(undefined, { guest: true, lines: [] })).toBe(true);
    expect(targetingSchema.safeParse({ ...target, accounts: ["bad"] }).success).toBe(false);
    expect(targetingSchema.safeParse({ ...target, skus: ["a", "a"] }).success).toBe(false);
  });
  it("requires both a matching customer and a qualifying cart line", () => {
    expect(matchesTargeting(target, { account, lines: [{ sku: "sku-a" }] })).toBe(true);
    expect(matchesTargeting(target, { account: "other", cohort: "returning",
      lines: [{ sku: "b", categoryIds: [category] }] })).toBe(true);
    expect(matchesTargeting(target, { account, lines: [{ sku: "b" }] })).toBe(false);
    expect(matchesTargeting(target, { account: "other", cohort: "new",
      lines: [{ sku: "sku-a" }] })).toBe(false);
    expect(matchesTargeting(target, { guest: true, account, cohort: "returning",
      lines: [{ sku: "sku-a" }] })).toBe(false);
  });
  it("allows either customer group or named account, and either SKU or category", () => {
    expect(matchesTargeting({ ...target, accounts: [], cohorts: [], skus: [] },
      { guest: true, lines: [{ sku: "b", categoryIds: [category] }] })).toBe(true);
    expect(matchesTargeting({ ...target, skus: [], categories: [] },
      { account, lines: [] })).toBe(true);
  });
});

import { evaluate } from "./evaluate";
import { blank, emptyScenario } from "./templates";

it("uses the same targeting decision in simulation and checkout evaluation", () => {
  const now = "2026-12-22T00:00:00Z";
  const data = { ...blank, slug: "test", title: "test", headline: "test",
    start: now, end: "2026-12-23T00:00:00Z", targeting: { ...target, cohorts: ["returning"] } };
  const input = emptyScenario();
  input.at = now;
  input.values.shipping = 30;
  const config = { ...data, targeting: { ...target, cohorts: ["returning" as const] }, freight: 0 };
  expect(evaluate(config, input).shipping).toBe(30);
  input.target = { guest: false, account, lines: [{ sku: "sku-a", categoryIds: [] }] };
  expect(evaluate(config, input).shipping).toBe(0);
});
