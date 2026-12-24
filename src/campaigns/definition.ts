import { z } from "zod";
import { appearanceSchema } from "./appearance-schema";
import { targetingSchema } from "./targeting";
import { landingInformationSchema } from "./landing-information";
import { fields } from "./scenario-fields";
import { formulaSchema } from "./formula";
import { transitionsSchema, transitionErrors } from "./workflow-transitions";
export { fields } from "./scenario-fields";
export const policies = {
  cumulative: "تجمیعی",
  exclusive: "انحصاری",
  highest: "بالاترین سطح",
  lowest: "پایین‌ترین سطح",
  first: "اولین",
  last: "آخرین",
  priority: "اولویت",
  choice: "انتخاب مشتری",
  best: "بیشترین منفعت",
  cheapest: "کمترین هزینه",
  random: "تصادفی",
  weighted: "وزن‌دار",
  maximum: "حداکثر تعداد",
  minimum: "حداقل تعداد",
  exact: "تعداد دقیق",
  budget: "در حد بودجه",
  sequential: "مرحله‌ای",
};
export const actions = {
  fixed: "تخفیف ثابت",
  percent: "تخفیف درصدی",
  shipping: "تخفیف ارسال",
  gift: "هدیه کالایی",
  message: "نمایش پیام",
};
export const operators = {
  gte: "حداقل",
  lte: "حداکثر",
  eq: "برابر",
  ne: "نابرابر",
  gt: "بیشتر",
  lt: "کمتر",
};
export const math = {
  identity: "بدون تغییر",
  add: "جمع",
  subtract: "تفریق",
  multiply: "ضرب",
  divide: "تقسیم صحیح",
  percent: "درصد",
  min: "کمینه",
  max: "بیشینه",
};
const id = z
  .string()
  .regex(/^[a-z][a-z0-9_-]{0,47}$/)
  .refine((s) => !Object.hasOwn(Object.prototype, s));
const money = z.int().nonnegative();
const ids = z
  .array(id)
  .max(64)
  .refine((a) => new Set(a).size === a.length);
const title = z.string().trim().min(1).max(180);
const field = z.enum(fieldsKeys());
function fieldsKeys() {
  return Object.keys(fields) as [
    keyof typeof fields,
    ...(keyof typeof fields)[],
  ];
}
export const joins = {
  all: "همه",
  any: "حداقل یکی",
  none: "هیچ‌کدام",
  min: "حداقل",
  max: "حداکثر",
  exact: "دقیقاً",
  xor: "فقط یکی",
};
const join = z.enum(Object.keys(joins) as [keyof typeof joins]);
const branch = z.strictObject({
  id,
  title,
  join,
  count: money,
  parent: id.optional(),
});
const condition = z
  .strictObject({
    parent: id.optional(),
    field,
    math: z.enum(Object.keys(math) as [keyof typeof math]),
    operand: money,
    op: z.enum(Object.keys(operators) as [keyof typeof operators]),
    value: money,
    formula: formulaSchema.optional(),
  })
  .refine((c) => !!c.formula || c.math !== "divide" || c.operand !== 0, "تقسیم بر صفر");
export const rule = z
  .strictObject({
    id,
    title,
    description: z.string().max(1200).default(""),
    tier: money,
    priority: money,
    weight: z.int().min(1).max(1000000),
    join,
    branches: z.array(branch).max(8).default([]),
    count: money,
    conditions: z.array(condition).max(16),
    requires: ids,
    excludes: ids,
    replaces: ids,
    action: z.enum(Object.keys(actions) as [keyof typeof actions]),
    amount: money,
    cap: money,
    cost: money,
    giftSource: z.enum(["catalog", "custom"]).optional(),
    giftQuantity: z.int().min(1).max(1000).optional(),
    giftStock: z.int().nonnegative().max(1_000_000).optional(),
    giftRetail: money.optional(),
    giftWeightGrams: z.int().min(1).max(50000).optional(),
    base: field,
    sku: z.string().max(80),
  })
  .refine(
    (r) => r.action !== "percent" || (r.amount <= 100 && r.cap > 0),
    "درصد یا سقف نامعتبر",
  )
  .superRefine((r, ctx) => {
    if (r.action === "gift" && r.giftSource === "custom" &&
        (!r.sku.startsWith("MANUAL-GIFT-") || r.cost <= 0 || r.giftWeightGrams === undefined))
      ctx.addIssue({ code: "custom", message: "عنوان، هزینهٔ تأمین و وزن هدیهٔ دستی را کامل کنید." });
    if (r.action === "gift" && r.giftSource === "custom" && r.giftStock === undefined)
      ctx.addIssue({ code: "custom", message: "موجودی و بهای گیفت دستی را کامل کنید." });
    if ((r.action !== "gift" || r.giftSource !== "custom") &&
        (r.giftRetail !== undefined || r.giftWeightGrams !== undefined || r.giftStock !== undefined))
      ctx.addIssue({ code: "custom", message: "ارزش و وزن فقط برای گیفت دستی مجاز است." });
    const seen = new Set<string>();
    const fail = () =>
      ctx.addIssue({
        code: "custom",
        message: "گروه شرط نامعتبر، خالی یا دارای چرخه است",
      });
    for (const b of r.branches) {
      if (seen.has(b.id) || (b.parent && !seen.has(b.parent))) fail();
      seen.add(b.id);
    }
    if (r.conditions.some((c) => c.parent && !seen.has(c.parent))) fail();
    for (const b of [
      ...r.branches,
      { id: undefined, join: r.join, count: r.count },
    ]) {
      const n = [...r.conditions, ...r.branches].filter(
        (c) => c.parent === b.id,
      ).length;
      if (
        (b.id && !n) ||
        (["min", "exact"].includes(b.join) && b.count > n) ||
        (!n && ["any", "xor"].includes(b.join))
      )
        fail();
    }
  });
export const group = z.strictObject({
  id,
  title,
  policy: z.enum(Object.keys(policies) as [keyof typeof policies]),
  limit: z.int().min(1).max(64),
  minSelections: z.int().min(1).max(64).optional(),
  lock: z.boolean(),
  rules: z.array(rule).max(64),
}).superRefine((value, ctx) => {
  if (value.minSelections !== undefined &&
      (value.policy !== "choice" || value.minSelections > value.limit || value.minSelections > value.rules.length))
    ctx.addIssue({ code: "custom", message: "حداقل انتخاب باید در گروه انتخاب مشتری و حداکثر برابر سقف و تعداد گزینه‌ها باشد." });
});
export const scenario = z.strictObject({
  values: z.strictObject(
    Object.fromEntries(Object.keys(fields).map((k) => [k, money])) as Record<
      keyof typeof fields,
      typeof money
    >,
  ),
  quantities: z.record(id, money).default({}),
  selected: ids,
  confirmed: ids,
  stock: z.record(id, money),
  draw: z.int().min(0).max(999999),
  at: z.iso.datetime(),
  target: z.strictObject({
    guest: z.boolean(),
    account: z.string().max(100).optional(),
    cohort: z.enum(["new", "returning"]).optional(),
    lines: z.array(z.strictObject({
      sku: z.string().max(100),
      categoryIds: z.array(z.string().regex(/^[0-9a-f]{24}$/)).max(100),
    })).max(100),
  }).optional(),
});
export const definition = z
  .strictObject({
    schema: z.literal(1),
    slug: id,
    title,
    headline: title,
    appearance: appearanceSchema.optional(),
    information: landingInformationSchema.optional(),
    targeting: targetingSchema.optional(),
    featuredSkus: z.array(z.string().trim().min(1).max(100)).max(12).optional(),
    homeBanner: z.boolean().optional(),
    bannerLabel: title.optional(),
    floatingButton: z.boolean().optional(),
    requireFortune: z.boolean().optional(),
    maxReadings: z.int().min(1).max(1000).optional(),
    copy: z
      .strictObject({
        intro: title,
        wish: title,
        read: title,
        again: title,
        reflection: title,
        closing: title,
        gift: z.strictObject({
          intro: title,
          open: title,
          title: title,
          continue: title,
        }).optional(),
      })
      .optional(),
    freight: money.nullable().default(null),
    prices: z
      .array(
        z.strictObject({
          id,
          sku: z.string().trim().min(1).max(100),
          name: title,
          price: money.nullable(),
        }),
      )
      .max(500)
      .default([]),
    start: z.iso.datetime().nullable(),
    end: z.iso.datetime().nullable(),
    groups: z.array(group).max(24),
    transitions: transitionsSchema.optional(),
    scenarios: z.array(z.strictObject({ title, input: scenario })).max(12),
  })
  .superRefine((d, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (d.requireFortune && d.slug !== "yalda")
      fail("اتصال فال فقط برای جشنواره یلدا در دسترس است.");
    if (d.start && d.end && Date.parse(d.end) <= Date.parse(d.start))
      fail("پایان باید پس از شروع باشد");
    if (d.homeBanner && !d.bannerLabel)
      fail("عنوان پیوند بنر را وارد کنید");
    if (d.featuredSkus && new Set(d.featuredSkus).size !== d.featuredSkus.length)
      fail("تنوع تکراری در مجموعه محصولات");
    if (
      new Set(d.prices.map((p) => p.sku)).size !== d.prices.length ||
      new Set(d.prices.map((p) => p.id)).size !== d.prices.length
    )
      fail("کالا تکراری است");
    const rules = d.groups.flatMap((g) => g.rules);
    const manualGiftSkus = rules.filter((r) => r.action === "gift" && r.giftSource === "custom")
      .map((r) => r.sku);
    if (new Set(manualGiftSkus).size !== manualGiftSkus.length)
      fail("شناسهٔ گیفت دستی تکراری است");
    for (const error of transitionErrors(d.groups, d.transitions)) fail(error);
    const all = new Set(rules.map((r) => r.id));
    if (
      rules.length > 64 ||
      all.size !== rules.length ||
      new Set(d.groups.map((g) => g.id)).size !== d.groups.length
    )
      fail("شناسه تکراری یا بیش از ۶۴ قانون");
    const previous = new Set<string>();
    for (const g of d.groups) {
      if (["minimum", "exact"].includes(g.policy) && g.limit > g.rules.length)
        fail("تعداد انتخاب ناممکن است");
      for (const r of g.rules) {
        if (
          [...r.requires, ...r.replaces].some((x) => !previous.has(x)) ||
          r.excludes.some((x) => x === r.id || !all.has(x))
        )
          fail(
            "ارجاع نامعتبر یا چرخه در " +
              r.id +
              "؛ وابستگی باید در گروه قبلی باشد",
          );
        if (
          r.requires.some(
            (x) => r.excludes.includes(x) || r.replaces.includes(x),
          )
        )
          fail("تعارض در " + r.id);
      }
      g.rules.forEach((r) => previous.add(r.id));
    }
  });
export type Definition = z.infer<typeof definition>;
export type Rule = z.infer<typeof rule>;
export type Group = z.infer<typeof group>;
export type Scenario = z.infer<typeof scenario>;

// Editor drafts may be incomplete. Publishing and checkout still use definition.
const draftText = z.string().max(180);
const draftRule = z.strictObject({
  ...rule.shape,
  title: draftText,
  branches: z.array(z.strictObject({ ...branch.shape, title: draftText })).max(8),
  conditions: z.array(z.strictObject(condition.shape)).max(16),
});
export const editorDefinition = z.strictObject({
  ...definition.shape,
  slug: z.string().max(48),
  title: draftText,
  headline: draftText,
  bannerLabel: draftText.optional(),
  copy: z.strictObject({
    intro: draftText, wish: draftText, read: draftText, again: draftText,
    reflection: draftText, closing: draftText,
    gift: z.strictObject({ intro: draftText, open: draftText, title: draftText, continue: draftText }).optional(),
  }).optional(),
  prices: z.array(z.strictObject({
    id, sku: z.string().max(100), name: draftText, price: money.nullable(),
  })).max(500),
  groups: z.array(z.strictObject({
    ...group.shape, title: draftText, rules: z.array(draftRule).max(64),
  })).max(24),
});
