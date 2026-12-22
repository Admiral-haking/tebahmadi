import type { Group, Rule } from "./definition";

export function moveCondition(rule: Rule, index: number, parent?: string): Rule | null {
  if (!Number.isInteger(index) || !rule.conditions[index] ||
      (parent !== undefined && !rule.branches.some(branch => branch.id === parent))) return null;
  const next = structuredClone(rule);
  next.conditions[index].parent = parent;
  return next;
}

export function moveBranch(rule: Rule, id: string, parent?: string): Rule | null {
  const next = structuredClone(rule);
  const branches = new Map(next.branches.map(branch => [branch.id, branch]));
  const branch = branches.get(id);
  if (!branch || (parent !== undefined && !branches.has(parent))) return null;
  branch.parent = parent;
  const sorted: Rule["branches"] = [], visited = new Set<string>(), visiting = new Set<string>();
  function visit(key: string): boolean {
    if (visited.has(key)) return true;
    const current = branches.get(key);
    if (!current || visiting.has(key)) return false;
    visiting.add(key);
    if (current.parent && !visit(current.parent)) return false;
    visiting.delete(key);
    visited.add(key);
    sorted.push(current);
    return true;
  }
  for (const key of branches.keys()) if (!visit(key)) return null;
  next.branches = sorted;
  return next;
}

export type RuleEdge = "requires" | "excludes" | "replaces";
export function toggleRuleConnection(
  groups: { rules: Rule[] }[], source: string, target: string, edge: RuleEdge,
): { rule: Rule; error?: never } | { error: "missing" | "order" | "conflict"; rule?: never } {
  const from = groups.findIndex(group => group.rules.some(rule => rule.id === source));
  const to = groups.findIndex(group => group.rules.some(rule => rule.id === target));
  if (from < 0 || to < 0 || source === target) return { error: "missing" };
  if (edge !== "excludes" && from >= to) return { error: "order" };
  const rule = structuredClone(groups[to].rules.find(item => item.id === target)!);
  if (!rule[edge].includes(source) &&
      (["requires", "excludes", "replaces"] as const).some(key => key !== edge && rule[key].includes(source)))
    return { error: "conflict" };
  rule[edge] = rule[edge].includes(source) ? rule[edge].filter(id => id !== source) : [...rule[edge], source];
  return { rule };
}

function idAllocator(groups: Group[], generate: () => string) {
  const used = new Set(groups.flatMap(group => [group.id, ...group.rules.map(rule => rule.id)]));
  return () => {
    for (let attempt = 0; attempt < 32; attempt++) {
      const id = generate();
      if (/^[a-z][a-z0-9_-]{0,47}$/.test(id) && !used.has(id)) { used.add(id); return id; }
    }
    throw Error("WORKFLOW_ID_CONFLICT");
  };
}
export function duplicateWorkflowRule(groups: Group[], id: string, generate: () => string) {
  if (groups.reduce((n, group) => n + group.rules.length, 0) >= 64) return null;
  const next = structuredClone(groups), group = next.find(item => item.rules.some(rule => rule.id === id));
  if (!group) return null;
  const copy = structuredClone(group.rules.find(rule => rule.id === id)!);
  copy.id = idAllocator(groups, generate)();
  group.rules.push(copy);
  return { groups: next, selected: copy.id };
}
export function duplicateWorkflowGroup(groups: Group[], id: string, generate: () => string) {
  const index = groups.findIndex(group => group.id === id);
  if (index < 0 || groups.length >= 24 ||
      groups.reduce((n, group) => n + group.rules.length, 0) + groups[index].rules.length > 64) return null;
  const allocate = idAllocator(groups, generate);
  const next = structuredClone(groups), copy = structuredClone(groups[index]);
  copy.id = allocate();
  const ids = new Map(copy.rules.map(rule => [rule.id, allocate()]));
  for (const rule of copy.rules) {
    rule.id = ids.get(rule.id)!;
    for (const edge of ["requires", "excludes", "replaces"] as const)
      rule[edge] = rule[edge].map(reference => ids.get(reference) ?? reference);
  }
  next.splice(index + 1, 0, copy);
  return { groups: next, selected: copy.id };
}
