"use client";

import { useState, type DragEvent, type ReactNode } from "react";
import { actions, fields, joins, math, operators, type Rule } from "@/campaigns/definition";
import { moveBranch, moveCondition } from "@/campaigns/workflow-connections";
import FormulaEditor from "./FormulaEditor";

function Choice<T extends string>({ label, options, value, set }: {
  label: string; options: Record<T, string>; value: T; set: (value: T) => void;
}) {
  return <label>{label}<select value={value} onChange={event => set(event.target.value as T)}>
    {Object.entries(options).map(([key, title]) => <option key={key} value={key}>{String(title)}</option>)}
  </select></label>;
}
function Amount({ label, value, set, min = 0 }: { label: string; value: number; set: (value: number) => void; min?: number }) {
  return <label>{label}<input type="number" min={min} step="1" value={value} onChange={event => {
    const n = Number(event.target.value);
    if (Number.isSafeInteger(n) && n >= min) set(n);
  }} /></label>;
}
type Item = { kind: "branch"; id: string } | { kind: "condition"; index: number };
const dragType = "application/x-campaign-condition";

export default function WorkflowInspector({ rule, change }: {
  rule: Rule; change: (update: (rule: Rule) => void) => void;
}) {
  const [message, tell] = useState("");
  function drag(event: DragEvent, item: Item) {
    event.stopPropagation();
    event.dataTransfer.setData(dragType, JSON.stringify(item));
    event.dataTransfer.effectAllowed = "move";
  }
  function drop(event: DragEvent, parent?: string) {
    event.preventDefault(); event.stopPropagation();
    try {
      const item = JSON.parse(event.dataTransfer.getData(dragType)) as Item;
      const next = item.kind === "branch" ? moveBranch(rule, item.id, parent) :
        item.kind === "condition" ? moveCondition(rule, item.index, parent) : null;
      if (!next) throw Error();
      change(draft => Object.assign(draft, next));
      tell("اتصال تغییر کرد.");
    } catch { tell("این اتصال مجاز نیست."); }
  }
  const dropProps = (parent?: string) => ({
    onDragOver: (event: DragEvent) => { if (event.dataTransfer.types.includes(dragType)) event.preventDefault(); },
    onDrop: (event: DragEvent) => drop(event, parent),
  });
  const box = { border: "1px solid #82a499", borderRadius: 8, padding: 12, marginBlock: 8 };
  function children(parent?: string, path = new Set<string>()): ReactNode {
    return <>
      {rule.conditions.map((condition, index) => condition.parent === parent && <fieldset key={index} style={box}>
        <legend draggable onDragStart={event => drag(event, { kind: "condition", index })}>شرط {index + 1} · برای جابه‌جایی بکشید</legend>
        <Choice label="گروه شرط" options={{ "": "ریشه", ...Object.fromEntries(rule.branches.map(b => [b.id, b.title])) }}
          value={condition.parent ?? ""} set={parentId => {
            const next = moveCondition(rule, index, parentId || undefined);
            if (next) change(draft => Object.assign(draft, next));
          }} />
        <FormulaEditor value={condition.formula} field={condition.field}
          change={value => change(d => { d.conditions[index].formula = value; })} />
        {!condition.formula && <>
          <Choice label="متغیر" options={fields} value={condition.field} set={value => change(d => { d.conditions[index].field = value; })} />
          <Choice label="فرمول" options={math} value={condition.math} set={value => change(d => { d.conditions[index].math = value; })} />
          {condition.math !== "identity" && <Amount label="عملوند" value={condition.operand} set={value => change(d => { d.conditions[index].operand = value; })} />}
        </>}
        <Choice label="مقایسه" options={operators} value={condition.op} set={value => change(d => { d.conditions[index].op = value; })} />
        <Amount label="مقدار" value={condition.value} set={value => change(d => { d.conditions[index].value = value; })} />
        <button type="button" onClick={() => change(d => { d.conditions.splice(index, 1); })}>حذف شرط</button>
      </fieldset>)}
      {rule.branches.filter(branch => branch.parent === parent && !path.has(branch.id)).map(branch => <fieldset key={branch.id} style={box} {...dropProps(branch.id)}>
        <legend draggable onDragStart={event => drag(event, { kind: "branch", id: branch.id })}>{branch.title} · زیرگروه</legend>
        <label>عنوان<input value={branch.title} onChange={event => change(d => { d.branches.find(b => b.id === branch.id)!.title = event.target.value; })} /></label>
        <Choice label="گروه بالادست" options={{ "": "ریشه", ...Object.fromEntries(rule.branches.filter(b => b.id !== branch.id).map(b => [b.id, b.title])) }}
          value={branch.parent ?? ""} set={parentId => {
            const next = moveBranch(rule, branch.id, parentId || undefined);
            if (next) { change(d => Object.assign(d, next)); tell("اتصال تغییر کرد."); }
            else tell("اتصال چرخه‌ای مجاز نیست.");
          }} />
        <Choice label="ترکیب شرط‌ها" options={joins} value={branch.join} set={value => change(d => { d.branches.find(b => b.id === branch.id)!.join = value; })} />
        {["min", "max", "exact"].includes(branch.join) && <Amount label="تعداد شرط" value={branch.count} set={value => change(d => { d.branches.find(b => b.id === branch.id)!.count = value; })} />}
        {children(branch.id, new Set([...path, branch.id]))}
        <button type="button" onClick={() => change(d => {
          d.branches = d.branches.filter(b => b.id !== branch.id);
          [...d.branches, ...d.conditions].forEach(child => { if (child.parent === branch.id) child.parent = branch.parent; });
        })}>حذف زیرگروه</button>
      </fieldset>)}
    </>;
  }
  return <section dir="rtl" aria-label="ویرایش گره قانون" style={box}>
    <h4>ویرایش قانون {rule.title}</h4>
    <label>عنوان قانون<input value={rule.title} onChange={event => change(d => { d.title = event.target.value; })} /></label>
    <label>توضیحات<input value={rule.description} maxLength={1200} onChange={event => change(d => { d.description = event.target.value; })} /></label>
    <Amount label="سطح" value={rule.tier} set={value => change(d => { d.tier = value; })} />
    <Amount label="اولویت" value={rule.priority} set={value => change(d => { d.priority = value; })} />
    <Amount label="وزن انتخاب" value={rule.weight} set={value => { if (value >= 1 && value <= 1000000) change(d => { d.weight = value; }); }} />
    <Choice label="عملیات" options={actions} value={rule.action} set={value => change(d => { d.action = value; })} />
    {["fixed", "percent", "shipping"].includes(rule.action) && <Amount label="مقدار عملیات" value={rule.amount} set={value => change(d => { d.amount = value; })} />}
    {rule.action === "percent" && <>
      <Choice label="مبنای درصد" options={fields} value={rule.base} set={value => change(d => { d.base = value; })} />
      <Amount label="سقف تخفیف" value={rule.cap} set={value => change(d => { d.cap = value; })} />
    </>}
    {rule.action === "gift" && <>
      <Choice label="نوع جایزه" options={{ catalog: "کالای فروشگاه", custom: "گیفت دستی" }} value={rule.giftSource ?? "catalog"}
        set={value => change(d => {
          if (value === "custom") {
            d.giftSource = value;
            d.sku = d.sku.startsWith("MANUAL-GIFT-") ? d.sku : `MANUAL-GIFT-${crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()}`;
            d.giftWeightGrams ??= 200;
            d.giftStock ??= 0;
            d.giftQuantity ??= 1;
          } else {
            delete d.giftSource;
            delete d.giftWeightGrams;
            delete d.giftStock;
            d.giftQuantity ??= 1;
            if (d.sku.startsWith("MANUAL-GIFT-")) d.sku = "";
          }
        })} />
      {rule.giftSource === "custom" ? <>
      <Amount label="موجودی اولیهٔ گیفت" value={rule.giftStock ?? 0} set={value => change(d => { d.giftStock = value; })} />
      <Amount label="وزن تقریبی هر گیفت (گرم)" min={1} value={rule.giftWeightGrams ?? 200} set={value => change(d => { d.giftWeightGrams = value; })} />
        <label>شناسهٔ داخلی<input value={rule.sku} readOnly /></label>
        <small>موجودی با فعال‌سازی نسخهٔ مالی ثبت و هنگام سفارش رزرو می‌شود.</small>
      </> : <label>شناسه کالای هدیه<input value={rule.sku} onChange={event => change(d => { d.sku = event.target.value; })} /></label>}
      <Amount label="تعداد این جایزه در هر سفارش واجدشرایط" min={1} value={rule.giftQuantity ?? 1} set={value => change(d => { d.giftQuantity = value; })} />
    </>}
    <Amount label={rule.action === "gift" ? "هزینه تأمین هر هدیه (تومان)" : "هزینه اضافه"}
      min={rule.action === "gift" && rule.giftSource === "custom" ? 1 : 0}
      value={rule.cost} set={value => change(d => { d.cost = value; })} />
    <fieldset style={box} {...dropProps()}><legend>شرط‌های قانون</legend>
      <Choice label="ترکیب شرط‌ها" options={joins} value={rule.join} set={value => change(d => { d.join = value; })} />
      {["min", "max", "exact"].includes(rule.join) && <Amount label="تعداد شرط" value={rule.count} set={value => change(d => { d.count = value; })} />}
      {children()}
    </fieldset>
    <button type="button" disabled={rule.conditions.length >= 16} onClick={() => change(d => {
      d.conditions.push({ field: "subtotal", math: "identity", operand: 0, op: "gte", value: 0 });
    })}>افزودن شرط</button>
    <button type="button" disabled={rule.branches.length >= 8} onClick={() => change(d => {
      d.branches.push({ id: "b" + crypto.randomUUID().slice(0, 8), title: "زیرگروه جدید", join: "all", count: 0 });
    })}>افزودن زیرگروه</button>
    <p role="status">{message}</p>
  </section>;
}
