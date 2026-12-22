"use client";

import { fields, type ScenarioField } from "@/campaigns/scenario-fields";
import { formulaDepth, formulaOperations, type Formula, type FormulaOperation } from "@/campaigns/formula";

const operations = Object.keys(formulaOperations) as FormulaOperation[];
const isOperation = (kind: Formula["kind"]): kind is FormulaOperation => operations.includes(kind as FormulaOperation);

function NodeEditor({ value, depth, change }: {
  value: Formula; depth: number; change: (value: Formula) => void;
}) {
  function setKind(kind: Formula["kind"]) {
    if (kind === "field") change({ kind, field: "subtotal" });
    else if (kind === "number") change({ kind, value: 1 });
    else if (isOperation(kind)) {
      change(isOperation(value.kind) && "left" in value
        ? { ...value, kind }
        : { kind, left: value, right: { kind: "number", value: 1 } });
    }
  }
  return <fieldset dir="rtl" style={{ border: "1px solid #9caea5", borderRadius: 8, padding: 8, marginBlock: 6 }}>
    <legend>جزء فرمول</legend>
    <label>نوع جزء<select value={value.kind} onChange={event => setKind(event.target.value as Formula["kind"])}>
      <option value="field">متغیر</option><option value="number">عدد ثابت</option>
      {(depth < formulaDepth || isOperation(value.kind)) && operations.map(op =>
        <option key={op} value={op}>{formulaOperations[op]}</option>)}
    </select></label>
    {value.kind === "field" && <label>متغیر<select value={value.field}
      onChange={event => change({ kind: "field", field: event.target.value as ScenarioField })}>
      {Object.entries(fields).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
    </select></label>}
    {value.kind === "number" && <label>عدد ثابت<input type="number" min="0" step="1" value={value.value}
      onChange={event => {
        const n = Number(event.target.value);
        if (Number.isSafeInteger(n) && n >= 0) change({ kind: "number", value: n });
      }} /></label>}
    {"left" in value && <>
      <NodeEditor value={value.left} depth={depth + 1} change={left => change({ ...value, left })} />
      <NodeEditor value={value.right} depth={depth + 1} change={right => change({ ...value, right })} />
    </>}
  </fieldset>;
}

export default function FormulaEditor({ value, field, change }: {
  value?: Formula; field: ScenarioField; change: (value: Formula | undefined) => void;
}) {
  return <div dir="rtl">
    <label><input type="checkbox" checked={Boolean(value)}
      onChange={event => change(event.target.checked ? { kind: "field", field } : undefined)} />
      فرمول چندمرحله‌ای</label>
    {value && <NodeEditor value={value} depth={0} change={change} />}
  </div>;
}
