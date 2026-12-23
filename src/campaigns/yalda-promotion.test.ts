import { describe, expect, it } from "vitest";
import { evaluate } from "./evaluate";
import { emptyScenario } from "./templates";
import { buildYaldaCompleteDraft, buildYaldaRewardDraft, buildYaldaSaleDraft } from "./yalda-promotion";

describe("Yalda promotion drafts", () => {
  it("keeps separate templates and composes one complete campaign", () => {
    const sale = buildYaldaSaleDraft();
    const rewards = buildYaldaRewardDraft();
    const complete = buildYaldaCompleteDraft();

    expect(sale.prices.map(({ sku, price }) => [sku, price])).toEqual([
      ["TA-HERBAL-SHAMPOO-40-PLANTS", 435_000],
      ["TA-HAIR-STRENGTHENING-OIL-40-PLANTS", 535_000],
      ["TA-QUEEN-OF-SPAIN-ARGAN-OIL", 535_000],
      ["TA-GISOO-HAIR-SUPERMIX", 535_000],
      ["TA-ANTI-SPOT-CREAM", 545_000],
      ["TA-BOTOX-CREAM", 545_000],
      ["TA-HYDRATING-CREAM", 545_000],
      ["TA-SUNSCREEN", 797_000],
      ["TA-WHEAT-GERM-CREAM", 497_000],
      ["TA-TINT", 335_000],
      ["TA-BROW-LIFT-GEL", 435_000],
      ["TA-PRO-VITAMIN-15-BROW-LASH", 595_000],
      ["TA-NAIL-STRENGTHENING-MIX", 575_000],
      ["TA-SLIMMING-OIL", 497_000],
      ["TA-QUINCE-SEED-OIL", 497_000],
      ["TA-UNWANTED-HAIR-OIL", 497_000],
      ["TA-MASSAGE-OIL", 497_000],
      ["TA-COCONUT-OIL", 367_000],
      ["TA-PUMPKIN-SEED-OIL-60ML", 497_000],
      ["TA-NOOR-MAH-HERBAL-MASCARA", 659_000],
      ["TA-DEODORANT-POWDER-20G", 337_000],
    ]);
    expect(sale.prices).toHaveLength(21);
    expect(complete.homeBanner).toBe(true);
    expect(sale.start).toBeNull();
    expect(sale.end).toBeNull();
    expect(sale.groups).toEqual([]);
    expect(rewards.prices).toEqual([]);
    expect(rewards.start).toBeNull();
    expect(rewards.end).toBeNull();
    expect(complete.slug).toBe("yalda-festival");
    expect(complete.prices).toHaveLength(21);
    expect(complete.groups).toHaveLength(rewards.groups.length);
    expect(complete.homeBanner).toBe(true);
    expect(complete.information?.terms).toContainEqual(
      expect.stringContaining("تینت هدیه"),
    );
  });

  it("applies the base gift, tint, and free-shipping thresholds strictly", () => {
    const data = buildYaldaRewardDraft();
    const input = emptyScenario();
    input.at = "2026-12-22T00:00:00Z";
    input.values.budget = 10_000_000;
    input.values.shipping = 179_000;
    data.start = "2026-12-20T00:00:00Z";
    data.end = "2026-12-24T00:00:00Z";

    for (const group of data.groups) {
      for (const rule of group.rules) {
        if (rule.action !== "gift") continue;
        rule.sku ||= `GIFT-${rule.id}`;
        input.stock[rule.id] = 1;
      }
    }

    input.values.subtotal = 2_500_000;
    expect(evaluate(data, input).effects.map((effect) => effect.id)).toEqual([
      "pomegranate-lipstick", "pomegranate-blush",
    ]);

    input.values.subtotal = 2_500_001;
    expect(evaluate(data, input).effects.map((effect) => effect.id)).toEqual([
      "pomegranate-lipstick", "pomegranate-blush", "tint-gift",
    ]);

    input.values.subtotal = 3_000_000;
    expect(evaluate(data, input).shipping).toBe(179_000);

    input.values.subtotal = 3_000_001;
    expect(evaluate(data, input).shipping).toBe(0);
  });

  it("requires one gift above four million and exactly two above six million", () => {
    const data = buildYaldaRewardDraft();
    expect(data.groups.find((group) => group.id === "choice-over-four")?.rules).toHaveLength(4);
    expect(data.groups.find((group) => group.id === "choice-over-six")?.rules).toHaveLength(6);
    const input = emptyScenario();
    input.at = "2026-12-22T00:00:00Z";
    input.values.budget = 10_000_000;
    data.start = "2026-12-20T00:00:00Z";
    data.end = "2026-12-24T00:00:00Z";

    for (const group of data.groups) {
      for (const rule of group.rules) {
        if (rule.action !== "gift") continue;
        rule.sku ||= `GIFT-${rule.id}`;
        input.stock[rule.id] = 1;
      }
    }

    input.values.subtotal = 4_000_000;
    expect(evaluate(data, input).selectionRequirements).toEqual([]);

    input.values.subtotal = 4_000_001;
    expect(evaluate(data, input).selectionRequirements).toEqual([
      expect.objectContaining({ groupId: "choice-over-four", minimum: 1, selected: 0 }),
    ]);

    const fourMillionChoice = data.groups.find((group) => group.id === "choice-over-four")!;
    input.selected = [fourMillionChoice.rules[0].id];
    expect(evaluate(data, input).selectionRequirements).toEqual([]);

    input.values.subtotal = 6_000_000;
    expect(evaluate(data, input).selectionRequirements).toEqual([]);
    expect(evaluate(data, input).effects).toContainEqual(
      expect.objectContaining({ id: fourMillionChoice.rules[0].id }),
    );

    input.values.subtotal = 6_000_001;
    const sixMillionChoice = data.groups.find((group) => group.id === "choice-over-six")!;
    input.selected = [sixMillionChoice.rules[0].id];
    expect(evaluate(data, input).selectionRequirements).toEqual([
      expect.objectContaining({ groupId: "choice-over-six", minimum: 2, selected: 1 }),
    ]);
    input.selected.push(sixMillionChoice.rules[1].id);
    expect(evaluate(data, input).selectionRequirements).toEqual([]);
  });

  it("blocks checkout when a guaranteed gift or enough choice options cannot be funded", () => {
    const data = buildYaldaRewardDraft();
    const input = emptyScenario();
    input.at = "2026-12-22T00:00:00Z";
    input.values.budget = 10_000_000;
    data.start = "2026-12-20T00:00:00Z";
    data.end = "2026-12-24T00:00:00Z";
    for (const group of data.groups) for (const rule of group.rules) {
      if (rule.action !== "gift") continue;
      rule.sku ||= `GIFT-${rule.id}`;
      input.stock[rule.id] = 1;
    }

    input.values.subtotal = 1_000;
    input.stock["pomegranate-lipstick"] = 0;
    expect(evaluate(data, input).unavailableRequirements).toEqual([
      expect.objectContaining({ groupId: "every-order-gifts", ruleId: "pomegranate-lipstick" }),
    ]);

    input.values.subtotal = 6_000_001;
    const sixMillionChoice = data.groups.find((group) => group.id === "choice-over-six")!;
    for (const rule of sixMillionChoice.rules) input.stock[rule.id] = 0;
    input.stock[sixMillionChoice.rules[0].id] = 1;
    input.stock["pomegranate-lipstick"] = 1;
    expect(evaluate(data, input).unavailableRequirements).toEqual([
      expect.objectContaining({ groupId: "choice-over-six", reason: "تعداد هدیه‌های دارای موجودی یا بودجه کافی نیست" }),
    ]);

    input.selected = [];
    input.values.subtotal = 3_000_001;
    input.values.shipping = 179_000;
    input.values.budget = 0;
    expect(evaluate(data, input).unavailableRequirements).toEqual([
      expect.objectContaining({ groupId: "free-shipping-over-three", ruleId: "free-shipping", reason: "بودجه کافی نیست" }),
    ]);
  });
});
