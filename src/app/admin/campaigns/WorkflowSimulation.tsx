"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { DateTime } from "luxon";
import { fields, type Definition, type Scenario } from "@/campaigns/definition";
import { evaluate } from "@/campaigns/evaluate";
import { emptyScenario } from "@/campaigns/templates";

export default function WorkflowSimulation({ data, edit }: {
  data: Definition; edit: (update: (draft: Definition) => void) => void;
}) {
  const [index, select] = useState(0), [title, name] = useState("");
  const deferred = useDeferredValue(data);
  const activeIndex = index < data.scenarios.length ? index : 0;
  const scenario = data.scenarios[activeIndex];
  function changeScenario(update: (input: Scenario) => void) {
    edit(draft => { const current = draft.scenarios[activeIndex]; if (current) update(current.input); });
  }
  function numberInput(label: string, value: number, set: (value: number) => void, max = Number.MAX_SAFE_INTEGER) {
    return <label key={label}>{label}<input type="number" min="0" max={max} step="1" value={value} onChange={event => {
      const n = Number(event.target.value);
      if (Number.isSafeInteger(n) && n >= 0 && n <= max) set(n);
    }} /></label>;
  }
  const result = useMemo(() => {
    const scenario = deferred.scenarios[activeIndex];
    if (!scenario) return null;
    try { return { output: evaluate(deferred, scenario.input) }; }
    catch (error) { return { error: error instanceof Error ? error.message : "پیکربندی نامعتبر است." }; }
  }, [deferred, activeIndex]);
  return <section dir="rtl" aria-label="شبیه‌سازی زنده گردش کار">
    <h4>شبیه‌سازی زنده</h4>
    <p>نتیجه بر اساس سناریوی ذخیره‌شده و موتور مشترک قوانین محاسبه می‌شود. هیچ پاداشی صادر نمی‌شود.</p>
    {!!data.scenarios.length && <label>سناریو<select value={activeIndex} onChange={event => select(Number(event.target.value))}>
      {data.scenarios.map((scenario, i) => <option key={i} value={i}>{scenario.title}</option>)}
    </select></label>}
    <label>نام سناریوی جدید<input value={title} maxLength={180} onChange={event => name(event.target.value)} /></label>
    <button type="button" disabled={!title.trim() || data.scenarios.length >= 12} onClick={() => {
      const next = data.scenarios.length;
      edit(d => { d.scenarios.push({ title: title.trim(), input: emptyScenario() }); });
      select(next); name("");
    }}>افزودن سناریو</button>
    {scenario && <details><summary>تنظیم ورودی سناریو</summary>
      <label>نام سناریو<input value={scenario.title} maxLength={180} onChange={event => edit(d => { d.scenarios[activeIndex].title = event.target.value; })} /></label>
      <label>زمان ارزیابی به وقت تهران<input type="datetime-local"
        value={DateTime.fromISO(scenario.input.at).setZone("Asia/Tehran").toFormat("yyyy-MM-dd'T'HH:mm")}
        onChange={event => {
          const date = DateTime.fromISO(event.target.value, { zone: "Asia/Tehran" });
          if (date.isValid) changeScenario(s => { s.at = date.toUTC().toISO()!; });
        }} /></label>
      {(Object.keys(fields) as (keyof typeof fields)[]).map(field => numberInput(fields[field], scenario.input.values[field],
        value => changeScenario(s => { s.values[field] = value; })))}
      {numberInput("عدد انتخاب تصادفی", scenario.input.draw, value => changeScenario(s => { s.draw = value; }), 999999)}
      {data.prices.map(price => numberInput("تعداد " + price.name, scenario.input.quantities[price.id] ?? 0,
        value => changeScenario(s => { s.quantities[price.id] = value; })))}
      {data.groups.flatMap(group => group.rules).map(rule => <fieldset key={rule.id}><legend>{rule.title || rule.id}</legend>
        {(["selected", "confirmed"] as const).map(key => <label key={key}><input type="checkbox" checked={scenario.input[key].includes(rule.id)}
          onChange={event => changeScenario(s => {
            s[key] = event.target.checked ? [...s[key], rule.id] : s[key].filter(id => id !== rule.id);
          })} />{key === "selected" ? "انتخاب مشتری" : "تأیید قبلی"}</label>)}
        {rule.action === "gift" && numberInput("موجودی هدیه", scenario.input.stock[rule.id] ?? 0,
          value => changeScenario(s => { s.stock[rule.id] = value; }))}
      </fieldset>)}
      <button type="button" onClick={() => { edit(d => { d.scenarios.splice(activeIndex, 1); }); select(0); }}>حذف سناریو</button>
    </details>}
    {result && <div aria-live="polite">
      {"error" in result ? <p>{result.error}</p> : <>
        <p>{result.output.active ? "در بازه اجرا" : "خارج از بازه اجرا"} · پرداختی {result.output.payable.toLocaleString("fa-IR")} تومان</p>
        <ul>{result.output.trace.map(row => <li key={row.id}>
          {deferred.groups.flatMap(group => group.rules).find(rule => rule.id === row.id)?.title ?? row.id} · {row.reason}
        </li>)}</ul>
      </>}
    </div>}
  </section>;
}
