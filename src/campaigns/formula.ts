import { z } from "zod";
import { fields, type ScenarioField } from "./scenario-fields";

export const formulaOperations = {
  add: "جمع", subtract: "تفریق", multiply: "ضرب", divide: "تقسیم صحیح",
  percent: "درصد", min: "کمینه", max: "بیشینه",
};
export type FormulaOperation = keyof typeof formulaOperations;
export type Formula =
  | { kind: "field"; field: ScenarioField }
  | { kind: "number"; value: number }
  | { kind: FormulaOperation; left: Formula; right: Formula };
export const formulaDepth = 4;
const fieldNames = Object.keys(fields) as [ScenarioField, ...ScenarioField[]];
const operations = Object.keys(formulaOperations) as [FormulaOperation, ...FormulaOperation[]];
const leaf = [
  z.strictObject({ kind: z.literal("field"), field: z.enum(fieldNames) }),
  z.strictObject({ kind: z.literal("number"), value: z.int().nonnegative() }),
] as const;
const node: z.ZodType<Formula> = z.lazy(() => z.union([
  ...leaf,
  z.strictObject({ kind: z.enum(operations), left: node, right: node })
    .refine(n => n.kind !== "divide" || n.right.kind !== "number" || n.right.value !== 0,
      "تقسیم بر صفر"),
]));

// Bound traversal before recursive schema parsing, including for untrusted imports.
export const formulaSchema = z.unknown().superRefine((root, ctx) => {
  const pending: { value: unknown; depth: number }[] = [{ value: root, depth: 0 }];
  const seen = new Set<object>();
  let count = 0;
  while (pending.length) {
    const { value, depth } = pending.pop()!;
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        depth > formulaDepth || ++count > 31 || seen.has(value)) {
      ctx.addIssue({ code: "custom", message: "ساختار فرمول نامعتبر یا بیش از حد عمیق است" });
      return;
    }
    seen.add(value);
    const n = value as Record<string, unknown>;
    if (typeof n.kind === "string" && Object.hasOwn(formulaOperations, n.kind)) {
      pending.push({ value: n.left, depth: depth + 1 }, { value: n.right, depth: depth + 1 });
    }
  }
}).pipe(node);

export function evaluateFormula(formula: Formula, values: Record<ScenarioField, number>): number {
  function visit(n: Formula): bigint {
    if (n.kind === "field") return BigInt(values[n.field]);
    if (n.kind === "number") return BigInt(n.value);
    const a = visit(n.left), b = visit(n.right);
    if (n.kind === "divide" && b === BigInt(0)) throw Error("تقسیم بر صفر");
    const result = {
      add: () => a + b, subtract: () => a - b, multiply: () => a * b,
      divide: () => a / b, percent: () => a * b / BigInt(100),
      min: () => a < b ? a : b, max: () => a > b ? a : b,
    }[n.kind]();
    if (result > BigInt(Number.MAX_SAFE_INTEGER) || result < BigInt(Number.MIN_SAFE_INTEGER))
      throw Error("مقدار خارج از محدوده");
    return result;
  }
  return Number(visit(formula));
}
