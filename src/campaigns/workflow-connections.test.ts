import { describe, expect, it } from "vitest";
import { newRule } from "./templates";
import { moveBranch, moveCondition } from "./workflow-connections";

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
