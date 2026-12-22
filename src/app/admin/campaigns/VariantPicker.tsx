"use client";
import { useEffect, useState } from "react";
import { formatCommerceUnit } from "@/lib/format";
type Variant = {
  _id: string;
  sku: string;
  displayName: string;
  price: { model: string; amount: number; unitOfMeasure?: string };
  active: boolean;
  product: { status: string };
};
export default function VariantPicker({
  add, allowMeasured = false,
}: {
  allowMeasured?: boolean;
  add: (name: string, sku: string) => void;
}) {
  const [term, type] = useState(""),
    [rows, set] = useState<Variant[]>([]),
    [message, say] = useState("");
  useEffect(() => {
    set([]);
    say("");
    if (term.trim().length < 2) return;
    const token = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          "/api/admin/catalog/variants?limit=8&q=" +
            encodeURIComponent(term.trim()),
          { cache: "no-store", signal: token.signal },
        );
        if (!res.ok) throw Error();
        const data = await res.json();
        if (token.signal.aborted) return;
        set(data.data);
        if (!data.data.length) say("کالایی پیدا نشد.");
      } catch {
        if (!token.signal.aborted) say("جست‌وجو انجام نشد.");
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      token.abort();
    };
  }, [term]);
  return (
    <>
      <label>
        جست‌وجوی محصول یا تنوع
        <input
          type="search"
          value={term}
          onChange={(e) => type(e.target.value)}
        />
      </label>
      <span role="status">{message}</span>
      {rows.map((v) => (
        <button
          key={v._id}
          disabled={
            !v.active ||
            v.product.status !== "active" ||
            v.price.model !== "fixed" && !(allowMeasured && v.price.model === "per_unit")
          }
          onClick={() => {
            add(v.displayName, v.sku);
            type("");
          }}
        >
          {v.displayName} · {v.sku} · {v.price.amount.toLocaleString("fa")}{" "}
          تومان {v.price.model === "per_unit" && "برای هر " + formatCommerceUnit(v.price.unitOfMeasure)}
        </button>
      ))}
    </>
  );
}
