import { describe, expect, it } from "vitest";
import { definition } from "./definition";
import { evaluate } from "./evaluate";
import { emptyScenario, newRule } from "./templates";
import { yalda } from "./__fixtures__/yalda";
import { copyGroupTransitions, setDefaultTransition } from "./workflow-transitions";
import { calculate } from "./checkout";
import { poolSchema } from "./ledger";

function fixture() {
  const groups = ["a", "b", "c"].map(id => ({
    id: "g" + id, title: id, policy: "cumulative" as const, limit: 1, lock: false,
    rules: [{ ...newRule(id), title: id, action: "fixed" as const, amount: 10 }],
  }));
  const data = { ...yalda, start: "2030-01-01T00:00:00Z", end: "2030-01-03T00:00:00Z", groups };
  const input = emptyScenario();
  input.at = "2030-01-02T00:00:00Z";
  input.values.subtotal = 100;
  input.values.budget = 100;
  return { data, input };
}
describe("campaign workflow transitions", () => {
  it("routes on the selected rules and records skipped groups", () => {
    const { data, input } = fixture();
    const routed = { ...data, transitions: [
      { from: "ga", to: "gc", when: "selected" as const, rule: "a" },
      { from: "ga", to: "gb", when: "always" as const },
    ] };
    expect(definition.safeParse(routed).success).toBe(true);
    const result = evaluate(routed, input);
    expect(result.effects.map(e => e.id)).toEqual(["a", "c"]);
    expect(result.trace.find(row => row.id === "b")?.reason).toBe("مسیر اجرا نشده");
    const stopped = { ...routed, transitions: [
      { from: "ga", to: null, when: "selected" as const, rule: "a" }, routed.transitions[1],
    ] };
    expect(evaluate(stopped, input).effects.map(e => e.id)).toEqual(["a"]);
    const notSelected = { ...stopped, transitions: [
      { from: "ga", to: null, when: "not_selected" as const, rule: "a" },
      { from: "ga", to: "gb", when: "always" as const },
    ] };
    expect(evaluate(notSelected, input).effects.map(e => e.id)).toEqual(["a", "b", "c"]);
  });
  it("rejects cycles, future rule references, missing fallbacks and unreachable branches", () => {
    const { data } = fixture();
    const invalid = [
      [{ from: "gb", to: "ga", when: "always" }],
      [{ from: "ga", to: "gc", when: "selected", rule: "c" }, { from: "ga", to: null, when: "always" }],
      [{ from: "ga", to: "gc", when: "selected", rule: "a" }],
      [{ from: "ga", to: null, when: "always" }, { from: "ga", to: "gc", when: "selected", rule: "a" }],
      [{ from: "missing", to: null, when: "always" }],
    ];
    for (const transitions of invalid) expect(definition.safeParse({ ...data, transitions }).success).toBe(false);
  });
  it("requires review if a new route skips a previously locked selection", () => {
    const { data, input } = fixture();
    data.groups[1].lock = true;
    input.confirmed = ["b"];
    const routed = { ...data, transitions: [{ from: "ga", to: "gc", when: "always" as const }] };
    expect(() => evaluate(routed, input)).toThrow();
  });
  it("connects group defaults without replacing conditional routes or allowing cycles", () => {
    const { data } = fixture();
    const edges = [{ from: "ga", to: "gc", when: "selected" as const, rule: "a" },
      { from: "ga", to: "gb", when: "always" as const }];
    expect(setDefaultTransition(data.groups, edges, "ga", null)).toEqual([
      edges[0], { from: "ga", to: null, when: "always" },
    ]);
    expect(setDefaultTransition(data.groups, edges, "gb", "ga")).toBeNull();
    expect(setDefaultTransition(data.groups, [], "gb", "gc")).toEqual([{ from: "gb", to: "gc", when: "always" }]);
    expect(edges[1].to).toBe("gb");
  });
  it("applies the same route to the authoritative checkout quote", () => {
    const { data } = fixture();
    const pool = poolSchema.parse({
      _id: "test_1", version: 1, enabled: true, remaining: 100, held: 0, consumed: 0,
      stock: {}, timeoutMs: 60000,
      checkout: { priority: 1, coupons: "after", limit: null, actor: "admin", updated: new Date() },
      data: { ...data, transitions: [
        { from: "ga", to: "gc", when: "selected", rule: "a" },
        { from: "ga", to: "gb", when: "always" },
      ] },
    });
    const cart = { subtotal: 100, coupon: 0, shipping: 0, weight: 0, account: "account",
      hasCoupon: false, selected: [], lines: [{ sku: "product", qty: 1, priceModel: "fixed",
        lineTotal: 100, unitPriceEffective: 100, variantId: "variant" }] };
    const result = calculate(pool, cart, new Date("2030-01-02T00:00:00Z"));
    expect(result?.summary.effects.map(effect => effect.id)).toEqual(["a", "c"]);
    expect(result?.summary.payable).toBe(80);
    expect(result?.quote.cost).toBe(20);
  });
  it("copies outgoing routes with remapped local rules and preserves incoming routes", () => {
    const edges = [
      { from: "ga", to: "gb", when: "always" as const },
      { from: "gb", to: "gc", when: "selected" as const, rule: "b" },
      { from: "gb", to: null, when: "always" as const },
    ];
    expect(copyGroupTransitions(edges, "gb", "gbcopy", new Map([["b", "bcopy"]]))).toEqual([
      ...edges, { from: "gbcopy", to: "gc", when: "selected", rule: "bcopy" },
      { from: "gbcopy", to: null, when: "always" },
    ]);
    expect(copyGroupTransitions(Array(128).fill(edges[1]), "gb", "gbcopy", new Map())).toBeNull();
  });
});
