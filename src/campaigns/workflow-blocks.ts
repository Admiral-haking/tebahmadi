import { rule, type Rule } from "./definition";

export function prepareRuleBlock(value: unknown): Rule {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("INVALID_BLOCK");
  return rule.parse({ ...value, requires: [], excludes: [], replaces: [] });
}

export function insertRuleBlock(block: Rule, id: string): Rule {
  return prepareRuleBlock({ ...structuredClone(block), id });
}
