"use client";
import { useEffect, useState } from "react";
import type { Targeting } from "@/campaigns/targeting";
import VariantPicker from "./VariantPicker";

export const emptyTarget = (): Targeting => ({ accounts: [], cohorts: [], skus: [], categories: [] });
type Option = { id: string; name: string };
function TargetSearch({ type, add }: { type: "accounts" | "categories"; add: (row: Option) => void }) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Option[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    setRows([]); setError("");
    if (query.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/admin/campaigns/target-options?type=" + type + "&q=" +
          encodeURIComponent(query.trim()), { signal: controller.signal, cache: "no-store" });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!controller.signal.aborted) {
          setRows(data.rows);
          if (!data.rows.length) setError("موردی پیدا نشد.");
        }
      } catch { if (!controller.signal.aborted) setError("جست‌وجو انجام نشد یا دسترسی ندارید."); }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, type]);
  return <>
    <label>{type === "accounts" ? "جست‌وجوی مشتری با نام یا تلفن" : "جست‌وجوی دسته"}
      <input type="search" maxLength={64} value={query} onChange={e => setQuery(e.target.value)} />
    </label>
    <span role="status">{error}</span>
    {rows.map(row => <button type="button" key={row.id} onClick={() => { add(row); setQuery(""); }}>
      {row.name} · {row.id.slice(-6)}
    </button>)}
  </>;
}
export default function TargetingEditor({ value, onChange }: {
  value?: Targeting; onChange: (v: Targeting | undefined) => void;
}) {
  const target = value ?? emptyTarget();
  const [names, setNames] = useState<Record<string, string>>({});
  const update = (next: Targeting) => {
    onChange(Object.values(next).some(list => list.length) ? next : undefined);
  };
  function add(type: "accounts" | "categories" | "skus", id: string, name: string) {
    if (target[type].includes(id) || target[type].length >= 100) return;
    setNames(old => ({ ...old, [id]: name }));
    update({ ...target, [type]: [...target[type], id] });
  }
  return <details>
    <summary>محدودیت مشتری و سبد</summary>
    <p>در هر بخش یکی از گزینه‌ها کافی است. اگر هر دو بخش تنظیم شوند، مشتری و سبد باید هر دو مشمول باشند. شرط کالا حضور حداقل یک تنوع یا دسته در سبد است. مزایا طبق قوانین جشنواره روی سفارش اعمال می‌شوند.</p>
    <fieldset><legend>گروه مشتری</legend>
      {(["new", "returning"] as const).map(c => <label key={c}>
        <input type="checkbox" checked={target.cohorts.includes(c)} onChange={e =>
          update({ ...target, cohorts: e.target.checked ? [...target.cohorts, c] : target.cohorts.filter(x => x !== c) })} />
        {c === "new" ? "بدون سفارش پرداخت‌شده یا بازپرداخت‌شده قبلی" : "دارای سفارش پرداخت‌شده یا بازپرداخت‌شده قبلی"}
      </label>)}
      <TargetSearch type="accounts" add={row => add("accounts", row.id, row.name)} />
    </fieldset>
    <fieldset><legend>کالاهای حاضر در سبد</legend>
      <VariantPicker allowMeasured add={(name, sku) => add("skus", sku, name)} />
      <TargetSearch type="categories" add={row => add("categories", row.id, row.name)} />
      <small>دسته دقیق محصول بررسی می‌شود. زیردسته‌ها را جداگانه انتخاب کنید.</small>
    </fieldset>
    {(["accounts", "skus", "categories"] as const).map(type => <div key={type}>
      {target[type].map(id => <div key={id}>
        {names[id] ?? id} <button type="button" onClick={() => update({ ...target, [type]: target[type].filter(x => x !== id) })}>حذف</button>
      </div>)}
    </div>)}
  </details>;
}
