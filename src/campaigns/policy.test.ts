import { it, expect } from "vitest";
import {
  schedule,
  isLive,
  businessDay,
  discount,
  selectReward,
} from "./policy";
it("gates scheduled campaigns at Tehran midnight and excludes the end", () => {
  const c = schedule.parse({
    status: "scheduled",
    start: "2026-12-20T20:30:00Z",
    end: "2026-12-21T20:30:00Z",
    stopped: false,
  });
  const start = new Date(c.start);
  expect(businessDay(start)).toBe("2026-12-21");
  expect(isLive(c, start)).toBe(true);
  expect(isLive(c, new Date(c.end))).toBe(false);
  expect(isLive({ ...c, stopped: true }, start)).toBe(false);
  expect(isLive({ ...c, status: "draft" }, start)).toBe(false);
});
it("caps integer Toman benefits", () => {
  expect(discount({ type: "percent", percent: 25, cap: 40 }, 103, 0)).toBe(25);
  expect(discount({ type: "shipping", cap: 40 }, 103, 50)).toBe(40);
  expect(discount({ type: "fixed", value: 400 }, 103, 50)).toBe(103);
});
it("excludes depleted or unaffordable candidates", () => {
  const r = {
    id: "a",
    weight: 1,
    enabled: true,
    eligible: true,
    remaining: 1,
    dailyRemaining: 1,
    customerRemaining: 1,
    stockAvailable: true,
    exposure: 100,
  };
  expect(selectReward([r], 100, 100)).toBe("a");
  expect(selectReward([r], 99, 100)).toBeNull();
  for (const change of [
    { remaining: 0 },
    { stockAvailable: false },
    { dailyRemaining: 0 },
    { eligible: false },
    { customerRemaining: 0 },
  ])
    expect(selectReward([{ ...r, ...change }], 100, 100)).toBeNull();
});
