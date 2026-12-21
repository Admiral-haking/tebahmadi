"use client";

import { useEffect, useMemo, useState } from "react";
import type { Definition } from "@/campaigns/definition";
import { revisionDiff } from "@/campaigns/revision-diff";

const labels: Record<string, string> = {
  title: "عنوان", headline: "پیام اصلی", slug: "شناسه", start: "آغاز", end: "پایان",
  groups: "گروه‌ها", rules: "قوانین", conditions: "شرط‌ها", prices: "قیمت‌ها",
  scenarios: "سناریوها", amount: "مبلغ", cap: "سقف", cost: "هزینه",
  policy: "سیاست", limit: "حد", lock: "قفل", copy: "متن‌ها",
  freight: "ارسال", sku: "شناسه کالا", action: "عملیات", enabled: "فعال",
};
function pathLabel(path: string) {
  return path.split(".").map(part => /^\d+$/.test(part)
    ? (Number(part) + 1).toLocaleString("fa-IR") : labels[part] ?? part).join(" / ");
}

export default function RevisionReview({ draft, versions, restore }: {
  draft: Definition; versions: number[]; restore: (data: Definition) => void;
}) {
  const [version, select] = useState(0);
  const [snapshot, setSnapshot] = useState<Definition>();
  const [error, tell] = useState("");
  useEffect(() => {
    setSnapshot(undefined);
    tell("");
    if (!version || !draft.slug) return;
    const controller = new AbortController();
    fetch(`/api/admin/campaigns?slug=${encodeURIComponent(draft.slug)}&version=${version}`,
      { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        const body = await response.json() as { result: { data: Definition } | null };
        if (!body.result || body.result.data.slug !== draft.slug) throw Error();
        if (!controller.signal.aborted) setSnapshot(body.result.data);
      })
      .catch(() => { if (!controller.signal.aborted) tell("دریافت نسخه ممکن نشد."); });
    return () => controller.abort();
  }, [draft.slug, version]);
  const diff = useMemo(() => snapshot ? revisionDiff(snapshot, draft) : null, [snapshot, draft]);
  return <section dir="rtl" aria-label="مقایسه نسخه‌ها">
    <label>مقایسه با پیش‌نویس فعلی
      <select value={version || ""} onChange={event => {
        setSnapshot(undefined); tell(""); select(Number(event.target.value));
      }}>
        <option value="">انتخاب نسخه</option>
        {versions.map(v => <option key={v} value={v}>{v.toLocaleString("fa-IR")}</option>)}
      </select>
    </label>
    {error && <p role="alert">{error}</p>}
    {version > 0 && !snapshot && !error && <p role="status">در حال دریافت نسخه…</p>}
    {snapshot && diff && <>
      {!diff.changes.length ? <p>تغییری وجود ندارد.</p> : <div style={{ overflowX: "auto" }}>
        <table><thead><tr><th>بخش</th><th>نسخه انتخاب‌شده</th><th>پیش‌نویس فعلی</th></tr></thead>
          <tbody>{diff.changes.map(row => <tr key={row.path}>
            <th>{pathLabel(row.path)}</th><td>{row.before}</td><td>{row.after}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {diff.truncated && <p>فقط نخستین تغییرات نمایش داده می‌شوند.</p>}
      <button type="button" onClick={() => {
        if (confirm("این نسخه جایگزین پیش‌نویس فعلی شود؟")) restore(snapshot);
      }}>بازگردانی به پیش‌نویس</button>
    </>}
  </section>;
}
