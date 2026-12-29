import type { Db } from "mongodb";
import type { Definition } from "./definition";
import { evaluate } from "./evaluate";
import { emptyScenario } from "./templates";
import { giftInventoryForRules, giftRules } from "./gifts";

export type CampaignPreviewInput = {
  data: Definition;
  version: number;
  amount: number;
  quantity: number;
  budget: number;
  shipping: number;
  at: string;
};

export async function previewCampaign(db: Db, command: CampaignPreviewInput) {
  const rules = giftRules(command.data);
  const inventory = await giftInventoryForRules(db, rules, undefined, { includeUnavailable: true });
  const activePool = command.version > 0
    ? await db.collection<{ _id: string; stock?: Record<string, number> }>("campaign_pools").findOne(
      { _id: `${command.data.slug}_${command.version}`, enabled: true },
      { projection: { stock: 1 } },
    )
    : null;
  const input = emptyScenario();
  input.at = command.at;
  input.values = { ...input.values, subtotal: command.amount, eligible: command.amount,
    quantity: command.quantity, budget: command.budget, shipping: command.shipping };
  for (const rule of rules) {
    const available = activePool?.stock?.[rule.sku] ?? inventory.get(rule.sku)?.available ?? 0;
    input.stock[rule.id] = available;
  }
  const initial = evaluate(command.data, input);
  for (const group of command.data.groups.filter((candidate) => candidate.policy === "choice")) {
    const needed = group.minSelections ?? 1;
    const available = group.rules.filter((rule) =>
      initial.trace.find((row) => row.id === rule.id)?.reason === "در انتظار انتخاب",
    ).slice(0, needed);
    input.selected.push(...available.map((rule) => rule.id));
  }
  const result = evaluate(command.data, input);
  const allRules = command.data.groups.flatMap((group) => group.rules);
  const rewards = result.effects.map((effect) => {
    const rule = allRules.find((candidate) => candidate.id === effect.id)!;
    const gift = rule.action === "gift" ? inventory.get(rule.sku) : undefined;
    return { title: effect.title, action: effect.action, amount: effect.amount,
      quantity: rule.action === "gift" ? rule.giftQuantity ?? 1 : 1,
      gift: gift?.title, giftStock: input.stock[rule.id] ?? 0 };
  });
  const choices = command.data.groups.filter((group) => group.policy === "choice").flatMap((group) =>
    group.rules.filter((rule) => initial.trace.find((row) => row.id === rule.id)?.reason === "در انتظار انتخاب")
      .map((rule) => ({ title: rule.title, action: rule.action,
        gift: rule.action === "gift" ? inventory.get(rule.sku)?.title : undefined,
        quantity: rule.action === "gift" ? rule.giftQuantity ?? 1 : 1 })),
  );
  return { result, rewards, choices };
}
