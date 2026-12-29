import { describe, expect, it } from "vitest";
import {
  campaignBriefSchema,
  campaignBriefDraftSchema,
  fromCampaignDefinition,
  newCampaignBrief,
  toCampaignDefinition,
  toCampaignEditorDefinition,
  type CampaignBrief,
} from "./brief";

const base: CampaignBrief = {
  schema: 1,
  slug: "yalda-1405",
  title: "جشنواره یلدا",
  headline: "هدیه‌های ویژه برای خرید یلدا",
  start: "2026-12-20T20:30:00.000Z",
  end: "2026-12-21T20:29:59.000Z",
  freight: null,
  targeting: { accounts: [], cohorts: ["returning"], skus: [], categories: [] },
  prices: [{ id: "p1", sku: "SKU-1", name: "روغن نمونه", price: 497000 }],
  groups: [
    {
      id: "g1",
      title: "هدیه‌های انتخابی",
      mode: "choice",
      minimum: 1,
      maximum: 2,
      rewards: [
        {
          id: "r1",
          kind: "catalog",
          title: "تینت هدیه",
          description: "یک عدد",
          sku: "TINT-1",
          quantity: 2,
          cost: 0,
          join: "all",
          conditions: [
            { field: "subtotal", operator: "gte", value: 2500000 },
            { field: "quantity", operator: "gte", value: 2 },
          ],
        },
        {
          id: "r2",
          kind: "custom",
          title: "گیفت قرمز اناری",
          description: "هدیهٔ دستی",
          quantity: 1,
          cost: 35000,
          retailValue: 65000,
          stock: 20,
          weightGrams: 40,
          join: "any",
          conditions: [{ field: "spent", operator: "gt", value: 5000000 }],
        },
      ],
    },
  ],
};

describe("campaign brief adapter", () => {
  it("starts with an empty campaign and a generated slug", () => {
    const brief = newCampaignBrief("campaign-test");
    expect(brief.slug).toBe("campaign-test");
    expect(brief.title).toBe("");
    expect(brief.groups).toEqual([]);
    expect(brief.prices).toEqual([]);
  });

  it("keeps incomplete groups autosaveable while blocking their publication", () => {
    const draft = {
      ...newCampaignBrief("campaign-draft"),
      groups: [{ id: "g1", title: "هدیه‌های جشنواره", mode: "automatic" as const, rewards: [] }],
    };
    const editorData = toCampaignEditorDefinition(draft);
    expect(editorData.groups[0].rules).toEqual([]);
    expect(fromCampaignDefinition(editorData)).toEqual({ ok: true, brief: { ...draft, prices: [], freight: null } });
    expect(() => toCampaignDefinition(draft)).toThrow();
  });

  it("keeps an unfinished campaign price autosaveable but rejects a complete definition", () => {
    const draft = { ...base, prices: [{ ...base.prices[0], price: null }] };
    expect(campaignBriefDraftSchema.safeParse(draft).success).toBe(true);
    expect(campaignBriefSchema.safeParse(draft).success).toBe(false);
    expect(() => toCampaignDefinition(draft)).toThrow();
  });

  it("compiles conditions, customer choices, quantities, targeting and prices", () => {
    const definition = toCampaignDefinition(base);
    expect(definition.prices).toEqual(base.prices);
    expect(definition.targeting).toEqual(base.targeting);
    expect(definition.groups[0]).toMatchObject({
      policy: "choice",
      limit: 2,
      minSelections: 1,
      lock: false,
    });
    expect(definition.groups[0].rules[0]).toMatchObject({
      action: "gift",
      sku: "TINT-1",
      giftQuantity: 2,
      join: "all",
    });
    expect(definition.groups[0].rules[0].conditions.map((condition) => [condition.field, condition.op, condition.value]))
      .toEqual([["subtotal", "gte", 2500000], ["quantity", "gte", 2]]);
    expect(definition.groups[0].rules[1]).toMatchObject({
      action: "gift",
      giftSource: "custom",
      sku: "MANUAL-GIFT-r2",
      giftQuantity: 1,
      giftStock: 20,
      giftRetail: 65000,
      giftWeightGrams: 40,
      cost: 35000,
      join: "any",
    });
  });

  it("round-trips an editor-created brief without losing rule data", () => {
    const definition = toCampaignDefinition(base);
    const restored = fromCampaignDefinition(definition);
    expect(restored.ok).toBe(true);
    if (restored.ok) expect(restored.brief).toEqual(base);
  });

  it("supports each reward operation and percentage caps", () => {
    const brief: CampaignBrief = {
      ...base,
      groups: [{
        id: "g2",
        title: "مزایا",
        mode: "automatic",
        rewards: [
          { id: "r3", kind: "fixed", title: "تخفیف مبلغی", description: "", amount: 90000, conditions: [], join: "all" },
          { id: "r4", kind: "percent", title: "تخفیف درصدی", description: "", amount: 10, cap: 200000, base: "subtotal", conditions: [], join: "all" },
          { id: "r5", kind: "shipping", title: "ارسال رایگان", description: "", conditions: [], join: "all" },
          { id: "r6", kind: "message", title: "پیام جشنواره", description: "متن", conditions: [], join: "all" },
        ],
      }],
    };
    const definition = toCampaignDefinition(brief);
    expect(definition.groups[0].rules.map((rule) => rule.action)).toEqual([
      "fixed", "percent", "shipping", "message",
    ]);
    expect(definition.groups[0].rules[1]).toMatchObject({ amount: 10, cap: 200000, base: "subtotal" });
  });

  it("rejects bad choice limits, duplicate IDs and incomplete manual gifts", () => {
    expect(campaignBriefSchema.safeParse({
      ...base,
      groups: [{ ...base.groups[0], minimum: 3, maximum: 2 }],
    }).success).toBe(false);
    expect(campaignBriefSchema.safeParse({
      ...base,
      groups: [{ ...base.groups[0], rewards: [base.groups[0].rewards[0], { ...base.groups[0].rewards[1], id: "r1" }] }],
    }).success).toBe(false);
    expect(campaignBriefSchema.safeParse({
      ...base,
      groups: [{ ...base.groups[0], rewards: [{ ...base.groups[0].rewards[1], stock: undefined }] }],
    }).success).toBe(false);
  });

  it("reports legacy rules with nested branches for the advanced editor", () => {
    const definition = toCampaignDefinition(base);
    definition.groups[0].rules[1].branches = [{
      id: "b1", title: "زیرگروه", join: "all", count: 0,
    }];
    expect(fromCampaignDefinition(definition)).toMatchObject({ ok: false });
  });

  it("routes workflows and saved test scenarios to the advanced editor without dropping them", () => {
    const definition = toCampaignDefinition(base);
    definition.transitions = { /* deliberately unsupported by the simple editor */ } as never;
    expect(fromCampaignDefinition(definition)).toMatchObject({ ok: false });
  });

  it("rejects legacy options the simple editor cannot preserve", () => {
    const definition = toCampaignDefinition(base);
    definition.groups[0].lock = true;
    expect(fromCampaignDefinition(definition)).toMatchObject({ ok: false });
    definition.groups[0].lock = false;
    definition.groups[0].rules[0].priority = 2;
    expect(fromCampaignDefinition(definition)).toMatchObject({ ok: false });
  });
});
