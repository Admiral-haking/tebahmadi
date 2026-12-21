"use client";

import { useEffect, useState } from "react";
import type { Definition, Rule } from "@/campaigns/definition";
import { insertRuleBlock } from "@/campaigns/workflow-blocks";

type Block = { _id: string; rule: Rule };
const endpoint = "/api/admin/campaigns/workflow-blocks";
export default function WorkflowBlocks({ data, selected, edit }: {
  data: Definition; selected?: Rule; edit: (update: (draft: Definition) => void) => void;
}) {
  const [blocks, setBlocks] = useState<Block[]>([]), [message, tell] = useState("");
  const [busy, wait] = useState(false), [truncated, setTruncated] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error();
      const result = await response.json() as { blocks: Block[]; truncated: boolean };
      setBlocks(result.blocks); setTruncated(result.truncated);
    }).catch(() => { if (!controller.signal.aborted) tell("دریافت بلوک‌ها ممکن نشد."); });
    return () => controller.abort();
  }, []);
  async function send(method: "POST" | "PATCH", body: unknown) {
    const response = await fetch(endpoint, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw Error();
    return response.json();
  }
  async function save() {
    if (!selected) return;
    wait(true); tell("");
    try {
      const result = await send("POST", { rule: selected }) as { block: Block };
      setBlocks(current => [result.block, ...current].slice(0, 100));
      tell("بلوک ذخیره شد. روابط بیرونی در بلوک ذخیره نمی‌شوند.");
    } catch { tell("قانون را کامل کنید و دوباره ذخیره کنید."); }
    finally { wait(false); }
  }
  async function archive(id: string) {
    if (!confirm("این بلوک بایگانی شود؟")) return;
    wait(true); tell("");
    try {
      await send("PATCH", { id });
      setBlocks(current => current.filter(block => block._id !== id));
      tell("بلوک بایگانی شد.");
    } catch { tell("بایگانی بلوک ممکن نشد."); }
    finally { wait(false); }
  }
  const full = data.groups.reduce((n, group) => n + group.rules.length, 0) >= 64;
  return <section dir="rtl" aria-label="بلوک‌های قابل استفاده مجدد">
    <h4>بلوک‌های قابل استفاده مجدد</h4>
    <p>قانون انتخاب‌شده با شرط‌ها و عملیات ذخیره می‌شود. روابط بیرونی را پس از درج تنظیم کنید.</p>
    <button type="button" disabled={!selected || busy} onClick={() => void save()}>ذخیره قانون به‌عنوان بلوک</button>
    {truncated && <p>فقط ۱۰۰ بلوک اخیر نمایش داده می‌شود.</p>}
    {blocks.map(block => <div key={block._id}>
      <strong>{block.rule.title}</strong>
      <label>درج در گروه<select value="" disabled={full} onChange={event => {
        const groupId = event.target.value;
        if (!groupId) return;
        edit(draft => {
          const group = draft.groups.find(g => g.id === groupId);
          if (!group || draft.groups.reduce((n, g) => n + g.rules.length, 0) >= 64) return;
          let id: string;
          do { id = "r" + crypto.randomUUID().slice(0, 8); }
          while (draft.groups.some(g => g.rules.some(r => r.id === id)));
          group.rules.push(insertRuleBlock(block.rule, id));
        });
        tell("بلوک به پیش‌نویس افزوده شد.");
      }}>
        <option value="">انتخاب گروه</option>
        {data.groups.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}
      </select></label>
      <button type="button" disabled={busy} onClick={() => void archive(block._id)}>بایگانی</button>
    </div>)}
    <p role="status">{message}</p>
  </section>;
}
