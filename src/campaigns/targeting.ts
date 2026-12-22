import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-f]{24}$/);
const unique = <T extends z.ZodType<string>>(item: T) =>
  z.array(item).max(100).refine(values => new Set(values).size === values.length);
export const targetingSchema = z.strictObject({
  accounts: unique(objectId),
  cohorts: unique(z.enum(["new", "returning"])),
  skus: unique(z.string().trim().min(1).max(100)),
  categories: unique(objectId),
});
export type Targeting = z.infer<typeof targetingSchema>;
export type CustomerCohort = Targeting["cohorts"][number];
export type TargetFacts = {
  guest?: boolean;
  account?: string;
  cohort?: CustomerCohort;
  lines: { sku: string; categoryIds?: string[] }[];
};

// Customer criteria are ORed, as are cart criteria. Both sets must match.
export function matchesTargeting(target: Targeting | undefined, facts: TargetFacts) {
  if (!target) return true;
  if (target.accounts.length || target.cohorts.length) {
    if (facts.guest || !facts.account) return false;
    if (!target.accounts.includes(facts.account) &&
        !(facts.cohort && target.cohorts.includes(facts.cohort))) return false;
  }
  return !target.skus.length && !target.categories.length ||
    facts.lines.some(line => target.skus.includes(line.sku) ||
      line.categoryIds?.some(id => target.categories.includes(id)));
}

export function hasTargeting(target?: Targeting) {
  return Boolean(target && Object.values(target).some(values => values.length));
}
