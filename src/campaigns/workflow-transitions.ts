import { z } from "zod";

const identifier = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
export const transitionSchema = z.strictObject({
  from: identifier,
  to: identifier.nullable(),
  when: z.enum(["selected", "not_selected", "always"]),
  rule: identifier.optional(),
});
export const transitionsSchema = z.array(transitionSchema).max(128);
export type WorkflowTransition = z.infer<typeof transitionSchema>;

// Group order is a topological order. Every explicit route moves forward or
// ends the workflow. The final route is the required fallback.
export function transitionErrors(
  groups: { id: string; rules: { id: string }[] }[],
  transitions: WorkflowTransition[] = [],
) {
  const errors: string[] = [];
  const groupIndex = new Map(groups.map((group, index) => [group.id, index]));
  const ruleIndex = new Map(groups.flatMap((group, index) => group.rules.map(rule => [rule.id, index] as const)));
  const bySource = new Map<string, WorkflowTransition[]>();
  for (const edge of transitions) {
    const from = groupIndex.get(edge.from);
    const to = edge.to === null ? groups.length : groupIndex.get(edge.to);
    if (from === undefined || to === undefined || to <= from)
      errors.push("مسیر باید به گروه بعدی یا پایان اشاره کند: " + edge.from);
    if (edge.when === "always" ? edge.rule !== undefined :
      !edge.rule || from === undefined || ruleIndex.get(edge.rule) === undefined || ruleIndex.get(edge.rule)! > from)
      errors.push("شرط مسیر به قانون معتبر و پیشین نیاز دارد: " + edge.from);
    const list = bySource.get(edge.from) ?? [];
    list.push(edge);
    bySource.set(edge.from, list);
  }
  for (const [from, edges] of bySource) {
    if (edges.at(-1)?.when !== "always" || edges.slice(0, -1).some(edge => edge.when === "always"))
      errors.push("مسیر پیش‌فرض باید آخرین مسیر باشد: " + from);
    const conditions = edges.map(edge => edge.when + ":" + (edge.rule ?? ""));
    if (new Set(conditions).size !== conditions.length) errors.push("شرط مسیر تکراری است: " + from);
  }
  return errors;
}

export function nextWorkflowGroup(
  edges: WorkflowTransition[], from: string, selected: Set<string>,
) {
  return edges.find(edge => edge.from === from && (
    edge.when === "always" ||
    (edge.when === "selected" && selected.has(edge.rule!)) ||
    (edge.when === "not_selected" && !selected.has(edge.rule!))
  ))?.to;
}

export function setDefaultTransition(
  groups: { id: string }[], edges: WorkflowTransition[], from: string, to: string | null,
): WorkflowTransition[] | null {
  const source = groups.findIndex(group => group.id === from);
  const target = to === null ? groups.length : groups.findIndex(group => group.id === to);
  if (source < 0 || target <= source) return null;
  const defaults = edges.filter(edge => edge.from === from && edge.when === "always");
  if (defaults.length > 1 || (!defaults.length && edges.length >= 128)) return null;
  const fallback: WorkflowTransition = { from, to, when: "always" };
  return defaults.length
    ? edges.map(edge => edge === defaults[0] ? fallback : { ...edge })
    : [...edges.map(edge => ({ ...edge })), fallback];
}

export function copyGroupTransitions(
  edges: WorkflowTransition[], from: string, copy: string, ruleIds: Map<string, string>,
): WorkflowTransition[] | null {
  const outgoing = edges.filter(edge => edge.from === from);
  if (edges.length + outgoing.length > 128 || edges.some(edge => edge.from === copy)) return null;
  return [...edges, ...outgoing.map(edge => ({
    ...edge, from: copy, ...(edge.rule ? { rule: ruleIds.get(edge.rule) ?? edge.rule } : {}),
  }))];
}
