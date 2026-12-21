import type { Definition, Scenario, Rule } from "./definition";
import sample from "./yalda-template.json";
export const blank: Definition = {
  schema: 1,
  slug: "",
  title: "",
  headline: "",
  start: null,
  end: null,
  prices: [],
  freight: null,
  groups: [],
  scenarios: [],
};
export const yalda: Definition = { ...blank, ...sample };
export function emptyScenario(): Scenario {
  return {
    values: {
      subtotal: 0,
      shipping: 0,
      eligible: 0,
      spent: 0,
      orders: 0,
      weight: 0,
      budget: 0,
      participations: 0,
      quantity: 0,
    },
    at: new Date().toISOString(),
    stock: {},
    quantities: {},
    selected: [],
    confirmed: [],
    draw: 0,
  };
}
export function newRule(id: string): Rule {
  return {
    id,
    title: "",
    description: "",
    action: "message",
    amount: 0,
    base: "subtotal",
    cap: 0,
    sku: "",
    cost: 0,
    weight: 1,
    tier: 0,
    priority: 0,
    join: "all",
    count: 0,
    conditions: [],
    branches: [],
    requires: [],
    excludes: [],
    replaces: [],
  };
}
