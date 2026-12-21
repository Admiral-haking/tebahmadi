import { expect, it } from "vitest";
import { newRule } from "./templates";
import { prepareRuleBlock, insertRuleBlock } from "./workflow-blocks";

it("keeps reusable conditions while removing links to external rules", () => {
  const rule = { ...newRule("old"), title: "هدیه", requires: ["other"], excludes: ["blocked"] };
  const block = prepareRuleBlock(rule);
  expect(block.requires).toEqual([]);
  expect(block.excludes).toEqual([]);
  const inserted = insertRuleBlock(block, "fresh");
  expect(inserted.id).toBe("fresh");
  expect(rule.id).toBe("old");
  expect(inserted).not.toBe(block);
});

it("rejects incomplete reusable rules", () => {
  expect(() => prepareRuleBlock(newRule("old"))).toThrow();
});
