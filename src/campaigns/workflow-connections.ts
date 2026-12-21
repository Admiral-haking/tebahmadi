import type { Rule } from "./definition";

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
