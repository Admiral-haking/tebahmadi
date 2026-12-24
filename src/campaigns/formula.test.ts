import { describe, expect, it } from "vitest";
import { formulaSchema, evaluateFormula } from "./formula";
import { definition } from "./definition";
import { evaluate } from "./evaluate";
import { emptyScenario, newRule } from "./templates";
import { yalda } from "./__fixtures__/yalda";

const field = (name: "subtotal" | "quantity" | "shipping") => ({ kind: "field" as const, field: name });
const value = (n: number) => ({ kind: "number" as const, value: n });

describe("campaign formulas", () => {
  it("evaluates nested integer arithmetic using the scenario", () => {
    const formula = formulaSchema.parse({ kind: "multiply",
      left: { kind: "add", left: field("subtotal"), right: value(5) },
      right: field("quantity") });
    expect(evaluateFormula(formula, { subtotal: 100, quantity: 3, shipping: 0,
      eligible: 0, spent: 0, budget: 0, orders: 0, weight: 0, participations: 0 })).toBe(315);
  });
  it("rejects zero divisors, excessive depth and unsafe results", () => {
    expect(formulaSchema.safeParse({ kind: "divide", left: value(1), right: value(0) }).success).toBe(false);
    let nested: unknown = value(1);
    for (let i = 0; i < 12; i++) nested = { kind: "add", left: nested, right: value(1) };
    expect(formulaSchema.safeParse(nested).success).toBe(false);
    const formula = formulaSchema.parse({ kind: "multiply", left: value(Number.MAX_SAFE_INTEGER), right: value(2) });
    expect(() => evaluateFormula(formula, emptyScenario().values)).toThrow();
  });
  it("uses the same formula in campaign evaluation and rejects runtime division by zero", () => {
    const input = emptyScenario();
    input.at = "2030-01-02T00:00:00Z";
    input.values.subtotal = 100;
    input.values.quantity = 2;
    input.values.budget = 1000;
    const r = { ...newRule("rule"), title: "test", action: "fixed" as const, amount: 10,
      conditions: [{ field: "subtotal" as const, math: "identity" as const, operand: 0,
        op: "gte" as const, value: 200, formula: { kind: "multiply" as const, left: field("subtotal"), right: field("quantity") } }] };
    const data = { ...yalda, start: "2030-01-01T00:00:00Z", end: "2030-01-03T00:00:00Z",
      groups: [{ id: "group", title: "group", policy: "first" as const, limit: 1, lock: false, rules: [r] }] };
    expect(definition.safeParse(data).success).toBe(true);
    expect(evaluate(data, input).effects.map(e => e.id)).toEqual(["rule"]);
    const division = formulaSchema.parse({ kind: "divide", left: field("subtotal"), right: field("quantity") });
    input.values.quantity = 0;
    expect(() => evaluateFormula(division, input.values)).toThrow();
    const divided = { ...data, groups: [{ ...data.groups[0], rules: [{ ...r, join: "none" as const,
      conditions: [{ ...r.conditions[0], formula: division, op: "ne" as const }] }] }] };
    const result = evaluate(divided, input);
    expect(result.effects).toEqual([]);
    expect(result.trace[0].checks).toEqual([{ result: null, pass: false }]);
  });
});
