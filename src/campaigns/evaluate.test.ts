import { describe, it, expect } from "vitest";
import { definition, type Group } from "./definition";
import { evaluate } from "./evaluate";
import { newRule, emptyScenario } from "./templates";
import { yalda } from "./__fixtures__/yalda";
function setup(policy: Group["policy"]) {
  const input = emptyScenario();
  input.at = "2030-01-02T00:00:00Z";
  input.values.subtotal = 1000;
  input.values.budget = 1000;
  const rules = ["low", "high", "middle"].map((id, i) => ({
    ...newRule(id),
    title: id,
    tier: [1, 3, 2][i],
    action: "fixed" as const,
    amount: [100, 300, 200][i],
  }));
  const g: Group = {
    title: "آزمون",
    id: "g",
    policy,
    limit: 2,
    lock: false,
    rules,
  };
  const data = {
    ...yalda,
    start: "2030-01-01T00:00:00Z",
    end: "2030-01-03T00:00:00Z",
    groups: [g],
  };
  return {
    g,
    data,
    input,
    rules,
    run: () => evaluate(data, input).effects.map((e) => e.id),
  };
}
describe("configurable selection", () => {
  it.each([
    ["cumulative", "low high middle"],
    ["exclusive", "low"],
    ["highest", "high"],
    ["lowest", "low"],
    ["best", "high"],
    ["cheapest", "low"],
    ["last", "middle"],
    ["maximum", "low high"],
    ["exact", "low high"],
    ["minimum", "low high middle"],
    ["choice", ""],
  ] as const)("%s", (policy, expected) => {
    expect(setup(policy).run().join(" ")).toBe(expected);
  });
  it("respects symmetric exclusions and confirmed choices", () => {
    const { rules, g, input, run } = setup("choice");
    rules[0].excludes = ["high"];
    input.selected = ["low", "high"];
    expect(run()).toEqual(["low"]);
    input.selected = ["high"];
    input.confirmed = ["low"];
    expect(run()).toEqual(["high"]);
    g.lock = true;
    expect(run()).toEqual(["low"]);
    input.confirmed = ["high"];
    input.selected = ["low"];
    expect(run()).toEqual(["high"]);
  });
  it("rolls back exact groups below capacity and replays a weighted ticket", () => {
    const { input, run, g } = setup("exact");
    input.values.budget = 100;
    expect(run()).toEqual([]);
    input.values.budget = 1000;
    g.policy = "weighted";
    input.draw = 999999;
    expect(run()).toEqual(["middle"]);
    expect(run()).toEqual(["middle"]);
  });
  it("checks time, stock and safe arithmetic", () => {
    const { input, g, data, run } = setup("first");
    g.rules[0].action = "gift";
    g.rules[0].sku = "test";
    expect(run()).toEqual(["high"]);
    input.stock.low = 1;
    expect(run()).toEqual(["low"]);
    g.rules[0].conditions.push({
      field: "subtotal",
      math: "divide",
      operand: 2,
      op: "gt",
      value: 500,
    });
    expect(run()).toEqual(["high"]);
    g.rules[0].conditions[0].operand = 0;
    expect(definition.safeParse(data).success).toBe(false);
    g.rules[0].conditions = [];
    input.at = data.end;
    expect(run()).toEqual([]);
  });
  it("rejects cycles and preserves dependencies after replacement", () => {
    const { data, g, run } = setup("cumulative");
    const [a, b, c] = g.rules;
    g.rules = [a];
    data.groups.push(
      { ...g, id: "second", rules: [b] },
      { ...g, id: "third", rules: [c] },
    );
    b.requires = ["low"];
    c.replaces = ["low"];
    expect(run()).toEqual(["low", "high"]);
    b.requires = [];
    expect(run()).toEqual(["high", "middle"]);
    a.requires = ["high"];
    expect(() => run()).toThrow();
  });
});
it("evaluates nested branches, detects cycles and bounds shared stock", () => {
  const { g, input, run } = setup("cumulative");
  const r = g.rules[0];
  r.branches = [
    { id: "one", title: "اول", join: "none", count: 0 },
    { id: "two", title: "دوم", join: "xor", count: 0, parent: "one" },
  ];
  r.conditions = [
    {
      parent: "two",
      field: "subtotal",
      math: "identity",
      operand: 0,
      op: "gte",
      value: 1,
    },
  ];
  expect(run()).toEqual(["high", "middle"]);
  r.branches[0].parent = "two";
  expect(() => run()).toThrow();
  r.branches = [];
  r.conditions = [];
  for (const item of g.rules) {
    item.action = "gift";
    item.sku = "shared";
  }
  input.stock.low = 1;
  expect(run()).toEqual(["low"]);
});
it("applies configured prices and distinguishes free freight from unset", () => {
  const { data, input } = setup("choice");
  const config: import("./definition").Definition = {
    ...data,
    prices: [{ id: "p", sku: "001", name: "کالا", price: 37 }],
    freight: 0,
  };
  input.values.shipping = 30;
  input.quantities.p = 2;
  expect(evaluate(config, input).payable).toBe(1074);
  config.freight = null;
  expect(evaluate(config, input).payable).toBe(1104);
  config.prices[0].price = null;
  expect(() => evaluate(config, input)).toThrow("قیمت");
  expect(input.values.subtotal).toBe(1000);
});
