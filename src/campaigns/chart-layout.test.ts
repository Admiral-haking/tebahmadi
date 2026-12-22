import { expect, it } from "vitest";
import { chartLayout } from "./chart-layout";

it("keeps a zero baseline for positive, negative and empty series", () => {
  const layout = chartLayout([10, -5, 0]);
  expect(layout.bars).toHaveLength(3);
  expect(layout.bars[0].y).toBeLessThan(layout.zero);
  expect(layout.bars[1].y).toBe(layout.zero);
  expect(layout.bars[2].height).toBe(0);
  expect(chartLayout([]).bars).toEqual([]);
  expect(chartLayout([0]).bars[0].height).toBe(0);
});
