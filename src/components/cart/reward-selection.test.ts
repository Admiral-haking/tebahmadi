import { describe, expect, it } from "vitest";
import { groupGiftVariants, planRewardSelection } from "./reward-selection";

const option = (id: string, extra = {}) => ({
  id, group: "group", limit: 1, locked: false, confirmed: false,
  action: "fixed", giftProductId: undefined as string | undefined, giftSku: undefined as string | undefined,
  replaces: [] as string[], excludes: [] as string[], requires: [] as string[],
  reason: "در انتظار انتخاب", ...extra,
});

describe("reward selection", () => {
  it("groups variants only within the same single-choice reward group", () => {
    const rows = [
      option("red", { action: "gift", giftProductId: "tea", giftSku: "RED" }),
      option("discount", { action: "fixed" }),
      option("green", { action: "gift", giftProductId: "tea", giftSku: "GREEN" }),
      option("other", { action: "gift", giftProductId: "tea", giftSku: "OTHER", group: "other" }),
      option("bulk", { action: "gift", giftProductId: "tea", giftSku: "BULK", limit: 2 }),
      option("duplicate", { action: "gift", giftProductId: "tea", giftSku: "RED" }),
    ];
    expect(groupGiftVariants(rows).map(group => group.map(row => row.id)))
      .toEqual([["red", "green"], ["discount"], ["other"], ["bulk"], ["duplicate"]]);
  });
  it("explains replacement of the current choice before changing it", () => {
    expect(planRewardSelection([option("a"), option("b")], ["a"], "b", true))
      .toEqual({ kind: "confirm", conflicts: ["a"] });
  });
  it("never replaces a confirmed locked reward", () => {
    expect(planRewardSelection([option("a", { locked: true, confirmed: true }), option("b")], [], "b", true).kind)
      .toBe("blocked");
  });
  it("respects explicit exclusions across groups", () => {
    expect(planRewardSelection([option("a", { excludes: ["b"] }), option("b", { group: "other" })], ["a"], "b", true))
      .toEqual({ kind: "confirm", conflicts: ["a"] });
  });
  it("blocks removing a required selection", () => {
    expect(planRewardSelection([option("a"), option("b", { group: "other", requires: ["a"] })], ["a", "b"], "a", false).kind)
      .toBe("blocked");
  });
  it("blocks unavailable rewards and accepts independent choices", () => {
    expect(planRewardSelection([option("a", { reason: "موجودی کافی نیست" })], [], "a", true).kind).toBe("blocked");
    expect(planRewardSelection([option("a"), option("b", { group: "other" })], ["a"], "b", true))
      .toEqual({ kind: "apply" });
  });
  it("enforces group limits without removing unrelated choices", () => {
    expect(planRewardSelection([option("a", { limit: 2 }), option("b", { limit: 2 }), option("c", { limit: 2 })],
      ["a", "b"], "c", true).kind).toBe("blocked");
  });
  it("does not replace a reward needed by another selection", () => {
    expect(planRewardSelection([option("a"), option("b"), option("c", { group: "other", requires: ["a"] })],
      ["a", "c"], "b", true).kind).toBe("blocked");
  });
  it("explains explicitly configured replacements across groups", () => {
    expect(planRewardSelection([option("a"), option("b", { group: "other", replaces: ["a"] })],
      ["a"], "b", true)).toEqual({ kind: "confirm", conflicts: ["a"] });
  });
});
