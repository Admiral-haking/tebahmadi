import { describe, expect, it } from "vitest";
import { newCampaignBrief, toCampaignDefinition } from "./brief";
import { previewCampaign } from "./preview";
import type { Db } from "mongodb";

describe("campaign preview service", () => {
  it("uses the evaluator for automatic rewards and returns the payable total", async () => {
    const brief = {
      ...newCampaignBrief("campaign-preview"),
      title: "نمونهٔ جشنواره",
      headline: "هدیه برای خرید شما",
      start: "2026-12-29T00:00:00.000Z",
      end: "2026-12-30T00:00:00.000Z",
      groups: [{
        id: "g1", title: "خرید بالای یک میلیون", mode: "automatic" as const,
        rewards: [{
          id: "r1", title: "تخفیف مبلغی", description: "", kind: "fixed" as const,
          amount: 100000, join: "all" as const,
          conditions: [{ field: "subtotal" as const, operator: "gte" as const, value: 1000000 }],
        }],
      }],
    };
    const preview = await previewCampaign({} as Db, {
      data: toCampaignDefinition(brief), version: 0, amount: 1500000,
      quantity: 1, budget: 1000000, shipping: 179000, at: "2026-12-29T08:30:00.000Z",
    });
    expect(preview.result.effects).toMatchObject([{ title: "تخفیف مبلغی", amount: 100000 }]);
    expect(preview.result.payable).toBe(1579000);
    expect(preview.rewards).toMatchObject([{ title: "تخفیف مبلغی", action: "fixed", amount: 100000 }]);
  });

  it("shows customer gift choices and checks each gift against its stock", async () => {
    const brief = {
      ...newCampaignBrief("campaign-choice-preview"),
      title: "هدیهٔ انتخابی",
      headline: "یکی را انتخاب کنید",
      start: "2026-12-29T00:00:00.000Z",
      end: "2026-12-30T00:00:00.000Z",
      groups: [{
        id: "g1", title: "یک هدیه انتخاب کنید", mode: "choice" as const, minimum: 1, maximum: 2,
        rewards: ["red", "green"].map((id) => ({
          id, kind: "custom" as const, title: `گیفت ${id}`, description: "",
          quantity: 1, cost: 20000, stock: 5, weightGrams: 20,
          conditions: [], join: "all" as const,
        })),
      }],
    };
    const preview = await previewCampaign({} as Db, {
      data: toCampaignDefinition(brief), version: 0, amount: 2500000,
      quantity: 1, budget: 1000000, shipping: 179000, at: "2026-12-29T08:30:00.000Z",
    });
    expect(preview.choices.map((choice) => choice.title)).toEqual(["گیفت red", "گیفت green"]);
    expect(preview.result.effects.map((effect) => effect.title)).toEqual(["گیفت red"]);
  });
});
