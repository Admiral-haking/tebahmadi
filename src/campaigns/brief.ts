import { z } from "zod";
import {
  definition,
  editorDefinition,
  fields,
  operators,
  type Definition,
} from "./definition";
import { targetingSchema } from "./targeting";
import { appearanceSchema } from "./appearance-schema";
import { landingInformationSchema } from "./landing-information";

const id = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
const title = z.string().trim().min(1).max(180);
const draftTitle = z.string().trim().max(180);
const money = z.int().nonnegative();
const field = z.enum(Object.keys(fields) as [keyof typeof fields, ...(keyof typeof fields)[]]);
const join = z.enum(["all", "any"]);
const operator = z.enum(Object.keys(operators) as [keyof typeof operators, ...(keyof typeof operators)[]]);
const condition = z.strictObject({ field, operator, value: money });
const commonReward = z.strictObject({
  id,
  title,
  description: z.string().trim().max(1200).default(""),
  conditions: z.array(condition).max(16).default([]),
  join,
});

const reward = z.discriminatedUnion("kind", [
  commonReward.extend({
    kind: z.literal("catalog"),
    sku: z.string().trim().min(1).max(100),
    quantity: z.int().min(1).max(1000),
    cost: money.default(0),
    retailValue: money.optional(),
  }),
  commonReward.extend({
    kind: z.literal("custom"),
    quantity: z.int().min(1).max(1000),
    cost: z.int().positive(),
    retailValue: money.optional(),
    stock: z.int().nonnegative().max(1_000_000),
    weightGrams: z.int().min(1).max(50_000),
  }),
  commonReward.extend({ kind: z.literal("fixed"), amount: z.int().positive() }),
  commonReward.extend({
    kind: z.literal("percent"),
    amount: z.int().min(1).max(100),
    cap: z.int().positive(),
    base: field.default("subtotal"),
  }),
  commonReward.extend({ kind: z.literal("shipping") }),
  commonReward.extend({ kind: z.literal("message") }),
]);

const rewardGroup = z.discriminatedUnion("mode", [
  z.strictObject({
    id,
    title,
    mode: z.literal("automatic"),
    rewards: z.array(reward).min(1).max(64),
  }),
  z.strictObject({
    id,
    title,
    mode: z.literal("choice"),
    minimum: z.int().min(1),
    maximum: z.int().min(1),
    rewards: z.array(reward).min(1).max(64),
  }).superRefine((group, ctx) => {
    if (group.minimum > group.maximum || group.maximum > group.rewards.length) {
      ctx.addIssue({ code: "custom", message: "تعداد انتخاب باید بین یک و شمار گزینه‌های جایزه باشد." });
    }
  }),
]);
const rewardGroupDraft = z.discriminatedUnion("mode", [
  z.strictObject({
    id,
    title,
    mode: z.literal("automatic"),
    rewards: z.array(reward).max(64),
  }),
  z.strictObject({
    id,
    title,
    mode: z.literal("choice"),
    minimum: z.int().min(1).max(64),
    maximum: z.int().min(1).max(64),
    rewards: z.array(reward).max(64),
  }).superRefine((group, ctx) => {
    if (group.minimum > group.maximum || (group.rewards.length > 0 && group.maximum > group.rewards.length)) {
      ctx.addIssue({ code: "custom", message: "تعداد انتخاب باید با شمار گزینه‌های جایزه سازگار باشد." });
    }
  }),
]);

const priceRow = z.strictObject({
  id,
  sku: z.string().trim().min(1).max(100),
  name: title,
  price: money.nullable(),
});
const prices = z.array(priceRow).max(500);

const briefBase = {
  schema: z.literal(1),
  slug: id,
  title,
  headline: title,
  start: z.iso.datetime().nullable(),
  end: z.iso.datetime().nullable(),
  appearance: appearanceSchema.optional(),
  information: landingInformationSchema.optional(),
  targeting: targetingSchema.optional(),
  featuredSkus: z.array(z.string().trim().min(1).max(100)).max(12).optional(),
  homeBanner: z.boolean().optional(),
  bannerLabel: title.optional(),
  floatingButton: z.boolean().optional(),
  requireFortune: z.boolean().optional(),
  maxReadings: z.int().min(1).max(1000).optional(),
  copy: z.strictObject({
    intro: title,
    wish: title,
    read: title,
    again: title,
    reflection: title,
    closing: title,
    gift: z.strictObject({ intro: title, open: title, title, continue: title }).optional(),
  }).optional(),
  freight: money.nullable().default(null),
  prices: prices.default([]),
  groups: z.array(rewardGroup).max(24).default([]),
};

const campaignBriefBaseSchema = z.strictObject(briefBase);
type CampaignBriefBase = z.infer<typeof campaignBriefBaseSchema>;

function campaignBriefIssues(value: CampaignBriefBase, requirePrices: boolean) {
  const issues: { path: (string | number)[]; message: string }[] = [];
  if (requirePrices) {
    value.prices.forEach((row, index) => {
      if (row.price === null) issues.push({ path: ["prices", index, "price"], message: "قیمت جشنواره را وارد کنید." });
    });
  }
  if (value.start && value.end && Date.parse(value.end) <= Date.parse(value.start)) {
    issues.push({ path: ["end"], message: "پایان جشنواره باید بعد از آغاز باشد." });
  }
  const allIds = [
    ...value.prices.map((row) => row.id),
    ...value.groups.flatMap((group) => [group.id, ...group.rewards.map((item) => item.id)]),
  ];
  if (new Set(allIds).size !== allIds.length) {
    issues.push({ path: [], message: "شناسهٔ گروه، جایزه یا قیمت تکراری است." });
  }
  if (new Set(value.prices.map((row) => row.sku)).size !== value.prices.length) {
    issues.push({ path: ["prices"], message: "یک تنوع کالا بیش از یک بار ثبت شده است." });
  }
  if (value.featuredSkus && new Set(value.featuredSkus).size !== value.featuredSkus.length) {
    issues.push({ path: ["featuredSkus"], message: "تنوع تکراری در مجموعهٔ محصولات است." });
  }
  const giftSkus = value.groups.flatMap((group) => group.rewards)
    .filter((item) => item.kind === "custom")
    .map((item) => `MANUAL-GIFT-${item.id}`);
  if (new Set(giftSkus).size !== giftSkus.length) {
    issues.push({ path: ["groups"], message: "شناسهٔ گیفت دستی تکراری است." });
  }
  return issues;
}

function addBriefIssues(value: CampaignBriefBase, ctx: { addIssue: (issue: { code: "custom"; path: (string | number)[]; message: string }) => void }, requirePrices: boolean) {
  for (const issue of campaignBriefIssues(value, requirePrices)) {
    ctx.addIssue({ code: "custom", ...issue });
  }
}

export const campaignBriefSchema = campaignBriefBaseSchema.superRefine((value, ctx) => {
  addBriefIssues(value, ctx, true);
});

export const campaignBriefDraftSchema = campaignBriefBaseSchema.safeExtend({
  title: draftTitle,
  headline: draftTitle,
  copy: z.strictObject({
    intro: draftTitle,
    wish: draftTitle,
    read: draftTitle,
    again: draftTitle,
    reflection: draftTitle,
    closing: draftTitle,
    gift: z.strictObject({ intro: draftTitle, open: draftTitle, title: draftTitle, continue: draftTitle }).optional(),
  }).optional(),
  groups: z.array(rewardGroupDraft).max(24),
}).superRefine((value, ctx) => {
  addBriefIssues(value, ctx, false);
});

export type CampaignBrief = z.infer<typeof campaignBriefSchema>;
export type CampaignBriefDraft = z.infer<typeof campaignBriefDraftSchema>;
export type CampaignReward = z.infer<typeof reward>;

export function newCampaignBrief(slug = "campaign-new"): CampaignBriefDraft {
  return {
    schema: 1,
    slug,
    title: "",
    headline: "",
    start: null,
    end: null,
    freight: null,
    prices: [],
    groups: [],
  };
}

function campaignDefinitionInput(brief: CampaignBrief | CampaignBriefDraft) {
  return {
    schema: 1,
    slug: brief.slug,
    title: brief.title,
    headline: brief.headline,
    start: brief.start,
    end: brief.end,
    appearance: brief.appearance,
    information: brief.information,
    featuredSkus: brief.featuredSkus,
    homeBanner: brief.homeBanner,
    bannerLabel: brief.bannerLabel,
    floatingButton: brief.floatingButton,
    requireFortune: brief.requireFortune,
    maxReadings: brief.maxReadings,
    copy: brief.copy,
    prices: brief.prices,
    freight: brief.freight,
    targeting: brief.targeting,
    groups: brief.groups.map((group) => ({
      id: group.id,
      title: group.title,
      policy: group.mode === "choice" ? "choice" : "cumulative",
      limit: group.mode === "choice" ? group.maximum : Math.max(1, group.rewards.length),
      ...(group.mode === "choice" ? { minSelections: group.minimum } : {}),
      lock: false,
      rules: group.rewards.map((item) => {
        const action = item.kind === "catalog" || item.kind === "custom"
          ? "gift"
          : item.kind;
        const rule = {
          id: item.id,
          title: item.title,
          description: item.description,
          action,
          amount: item.kind === "fixed" || item.kind === "percent" ? item.amount : 0,
          base: item.kind === "percent" ? item.base : "subtotal",
          cap: item.kind === "percent" ? item.cap : 0,
          sku: item.kind === "catalog" ? item.sku : item.kind === "custom" ? `MANUAL-GIFT-${item.id}` : "",
          cost: item.kind === "catalog" || item.kind === "custom" ? item.cost : 0,
          tier: 0,
          priority: 0,
          weight: 1,
          join: item.join,
          count: 0,
          branches: [],
          conditions: item.conditions.map((row) => ({
            field: row.field,
            math: "identity" as const,
            operand: 0,
            op: row.operator,
            value: row.value,
          })),
          requires: [],
          excludes: [],
          replaces: [],
          ...(item.kind === "catalog" ? {
            giftQuantity: item.quantity,
            ...(item.retailValue === undefined ? {} : { giftRetail: item.retailValue }),
          } : {}),
          ...(item.kind === "custom" ? {
            giftSource: "custom",
            giftQuantity: item.quantity,
            giftStock: item.stock,
            giftWeightGrams: item.weightGrams,
            ...(item.retailValue === undefined ? {} : { giftRetail: item.retailValue }),
          } : {}),
        };
        return rule;
      }),
    })),
    scenarios: [],
  };
}

export function toCampaignDefinition(input: CampaignBrief | CampaignBriefDraft): Definition {
  const brief = campaignBriefSchema.parse(input);
  return definition.parse(campaignDefinitionInput(brief));
}

export function toCampaignEditorDefinition(input: CampaignBriefDraft) {
  const brief = campaignBriefDraftSchema.parse(input);
  return editorDefinition.parse(campaignDefinitionInput(brief));
}

export function fromCampaignDefinition(data: Definition):
  | { ok: true; brief: CampaignBriefDraft }
  | { ok: false; reason: string } {
  if (data.transitions || data.scenarios.length) {
    return { ok: false, reason: "این نسخه مسیرهای اجرایی یا سناریوهای ذخیره‌شده دارد." };
  }
  const groups: CampaignBriefDraft["groups"] = [];
  for (const group of data.groups) {
    if (group.policy !== "cumulative" && group.policy !== "choice") {
      return { ok: false, reason: "این نسخه از سیاست انتخاب پیشرفته استفاده می‌کند." };
    }
    if (group.lock) return { ok: false, reason: "این نسخه گروه انتخاب قفل‌شده دارد." };
    const rewards: CampaignBriefDraft["groups"][number]["rewards"] = [];
    for (const item of group.rules) {
      if (
        item.branches.length || item.requires.length || item.excludes.length || item.replaces.length ||
        item.tier !== 0 || item.priority !== 0 || item.weight !== 1 || item.count !== 0 ||
        (item.join !== "all" && item.join !== "any") ||
        item.conditions.some((row) => row.parent || row.math !== "identity" || row.operand !== 0 || row.formula)
      ) {
        return { ok: false, reason: "این نسخه شرط تو‌در‌تو یا وابستگی پیشرفته دارد." };
      }
      const common = {
        id: item.id,
        title: item.title,
        description: item.description,
        join: item.join,
        conditions: item.conditions.map((row) => ({ field: row.field, operator: row.op, value: row.value })),
      };
      if (item.action === "gift" && item.giftSource === "custom") {
        rewards.push({
          ...common,
          kind: "custom",
          quantity: item.giftQuantity ?? 1,
          cost: item.cost,
          stock: item.giftStock ?? 0,
          weightGrams: item.giftWeightGrams ?? 200,
          ...(item.giftRetail === undefined ? {} : { retailValue: item.giftRetail }),
        });
      } else if (item.action === "gift") {
        rewards.push({
          ...common,
          kind: "catalog",
          sku: item.sku,
          quantity: item.giftQuantity ?? 1,
          cost: item.cost,
          ...(item.giftRetail === undefined ? {} : { retailValue: item.giftRetail }),
        });
      } else if (item.action === "fixed") {
        rewards.push({ ...common, kind: "fixed", amount: item.amount });
      } else if (item.action === "percent") {
        rewards.push({ ...common, kind: "percent", amount: item.amount, cap: item.cap, base: item.base });
      } else if (item.action === "shipping") {
        rewards.push({ ...common, kind: "shipping" });
      } else if (item.action === "message") {
        rewards.push({ ...common, kind: "message" });
      } else {
        return { ok: false, reason: "این نوع جایزه در سازندهٔ ساده پشتیبانی نمی‌شود." };
      }
    }
    if (group.policy === "choice" && (group.minSelections ?? 1) > group.limit) {
      return { ok: false, reason: "حداقل و حداکثر انتخاب این نسخه معتبر نیست." };
    }
    groups.push({
      id: group.id,
      title: group.title,
      mode: group.policy === "choice" ? "choice" : "automatic",
      ...(group.policy === "choice" ? {
        minimum: group.minSelections ?? 1,
        maximum: group.limit,
      } : {}),
      rewards,
    } as CampaignBriefDraft["groups"][number]);
  }
  const brief = campaignBriefDraftSchema.safeParse({
    schema: 1,
    slug: data.slug,
    title: data.title,
    headline: data.headline,
    start: data.start,
    end: data.end,
    appearance: data.appearance,
    information: data.information,
    featuredSkus: data.featuredSkus,
    homeBanner: data.homeBanner,
    bannerLabel: data.bannerLabel,
    floatingButton: data.floatingButton,
    requireFortune: data.requireFortune,
    maxReadings: data.maxReadings,
    copy: data.copy,
    freight: data.freight,
    ...(data.targeting ? { targeting: data.targeting } : {}),
    prices: data.prices,
    groups,
  });
  return brief.success
    ? { ok: true, brief: brief.data }
    : { ok: false, reason: "بخشی از تعریف قدیمی با سازندهٔ ساده سازگار نیست." };
}
