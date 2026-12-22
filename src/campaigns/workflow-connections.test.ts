import { describe, expect, it } from "vitest";
import { newRule } from "./templates";
import { moveBranch, moveCondition, toggleRuleConnection, duplicateWorkflowGroup, duplicateWorkflowRule } from "./workflow-connections";

const rule = () => ({ ...newRule("rule"), branches: [
  { id: "a", title: "A", join: "all" as const, count: 0 },
  { id: "b", title: "B", join: "all" as const, count: 0, parent: "a" },
  { id: "c", title: "C", join: "all" as const, count: 0 },
], conditions: [{ field: "subtotal" as const, math: "identity" as const, operand: 0, op: "gte" as const, value: 100 }] });

describe("workflow connections", () => {
  it("moves a condition to a real branch without modifying the original", () => {
    const original = rule();
    expect(moveCondition(original, 0, "b")?.conditions[0].parent).toBe("b");
    expect(original.conditions[0]).not.toHaveProperty("parent");
    expect(moveCondition(original, 0, "missing")).toBeNull();
  });
  it("rejects recursive branch connections and orders parents before children", () => {
    expect(moveBranch(rule(), "a", "b")).toBeNull();
    expect(moveBranch(rule(), "b", "b")).toBeNull();
    const moved = moveBranch(rule(), "a", "c")!;
    expect(moved.branches.map(b => b.id)).toEqual(["c", "a", "b"]);
    expect(moved.branches[1].parent).toBe("c");
  });
  it("disconnects a branch to the root", () => {
    expect(moveBranch(rule(), "b", undefined)?.branches.find(b => b.id === "b")?.parent).toBeUndefined();
  });
});

describe("rule connections", () => {
  it("toggles valid relationships and rejects invalid ordering and conflicts", () => {
    const first = { ...newRule("first"), title: "First" };
    const second = { ...newRule("second"), title: "Second" };
    const groups = [
      { id: "g1", title: "First", policy: "cumulative" as const, limit: 1, lock: false, rules: [first] },
      { id: "g2", title: "Second", policy: "cumulative" as const, limit: 1, lock: false, rules: [second] },
    ];
    const linked = toggleRuleConnection(groups, "first", "second", "requires");
    expect(linked).toMatchObject({ rule: { requires: ["first"] } });
    expect(second.requires).toEqual([]);
    expect(toggleRuleConnection(groups, "second", "first", "requires")).toEqual({ error: "order" });
    expect(toggleRuleConnection(groups, "first", "first", "excludes")).toEqual({ error: "missing" });
    const withLink = [groups[0], { ...groups[1], rules: [linked.rule!] }];
    expect(toggleRuleConnection(withLink, "first", "second", "excludes")).toEqual({ error: "conflict" });
    expect(toggleRuleConnection(withLink, "first", "second", "requires")).toMatchObject({ rule: { requires: [] } });
  });
});

describe("workflow duplication", () => {
  it("duplicates groups with new identifiers and remaps internal relationships", () => {
    const a = { ...newRule("a"), excludes: ["b"] }, b = newRule("b");
    const groups = [{ id: "group", title: "Group", policy: "cumulative" as const, limit: 1, lock: false, rules: [a, b] }];
    let n = 0;
    const copy = duplicateWorkflowGroup(groups, "group", () => "copy" + ++n)!;
    expect(copy.groups).toHaveLength(2);
    expect(copy.groups[1].rules[0].excludes).toEqual([copy.groups[1].rules[1].id]);
    expect(copy.groups[0].rules[0].excludes).toEqual(["b"]);
    expect(copy.selected).toBe(copy.groups[1].id);
  });
  it("duplicates a rule without modifying its source and enforces limits", () => {
    const groups = [{ id: "g", title: "G", policy: "cumulative" as const, limit: 1, lock: false, rules: [newRule("a")] }];
    const copy = duplicateWorkflowRule(groups, "a", () => "new")!;
    expect(copy.groups[0].rules.map(r => r.id)).toEqual(["a", "new"]);
    expect(copy.selected).toBe("new");
    expect(duplicateWorkflowRule(groups, "missing", () => "new")).toBeNull();
    expect(duplicateWorkflowRule([{ ...groups[0], rules: Array.from({ length: 64 }, (_, i) => newRule("r" + i)) }], "r0", () => "new")).toBeNull();
  });
});
