"use client";
import { useEffect, useRef, useState } from "react";
import type { Definition } from "@/campaigns/definition";

type Draft = { id: string; revision: number; base: number; data: Definition; updated: string };
const endpoint = "/api/admin/campaigns/editor-drafts";
export function useEditorDrafts(enabled: boolean, dirty: boolean, data: Definition, base: number) {
  const [available, setAvailable] = useState<Draft[]>([]);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const state = useRef({ id: "", revision: 0, generation: 0, blocked: false, queue: Promise.resolve() });
  function enqueue(task: () => Promise<void>) {
    const s = state.current;
    const next = s.queue.then(task, task);
    s.queue = next.catch(() => {});
    return next;
  }
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const s = state.current;
    if (!s.id) s.id = crypto.randomUUID();
    void fetch(endpoint, { cache: "no-store" }).then(async response => {
      if (!response.ok) throw Error();
      const body = await response.json() as { drafts: Draft[] };
      if (!cancelled) { setAvailable(body.drafts); setReady(true); }
    }).catch(() => { if (!cancelled) setStatus("دریافت پیش‌نویس‌های خودکار ممکن نشد."); });
    return () => { cancelled = true; };
  }, [enabled]);
  useEffect(() => {
    if (!enabled || !ready || !dirty) return;
    const s = state.current;
    const generation = s.generation;
    const timer = setTimeout(() => {
      void enqueue(async () => {
        if (generation !== s.generation || s.blocked) return;
        try {
          const response = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: s.id, expected: s.revision, base, data }) });
          if (response.status === 409) {
            s.blocked = true;
            setStatus("پیش‌نویس در جای دیگری تغییر کرده است. صفحه را تازه کنید.");
            return;
          }
          if (!response.ok) throw Error();
          const body = await response.json() as { draft: Draft };
          s.revision = body.draft.revision;
          setStatus("پیش‌نویس خودکار ذخیره شد.");
        } catch { setStatus("ذخیره خودکار انجام نشد. دوباره ویرایش یا ذخیره کنید."); }
      });
    }, 1000);
    return () => clearTimeout(timer);
  }, [enabled, ready, dirty, data, base]);
  async function remove(draft: Pick<Draft, "id" | "revision">) {
    const response = await fetch(endpoint, { method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: draft.id, expected: draft.revision }) });
    if (!response.ok) throw Error("حذف پیش‌نویس ممکن نشد یا نسخه آن تغییر کرده است.");
    setAvailable(rows => rows.filter(row => row.id !== draft.id));
  }
  async function clear() {
    const s = state.current;
    s.generation++;
    await enqueue(async () => {
      if (s.revision) {
        try { await remove({ id: s.id, revision: s.revision }); }
        catch { setStatus("پاک‌کردن پیش‌نویس خودکار ممکن نشد."); }
      }
      s.id = crypto.randomUUID(); s.revision = 0; s.blocked = false;
    });
  }
  async function restore(draft: Draft) {
    await clear();
    const s = state.current;
    s.id = draft.id; s.revision = draft.revision; s.generation++;
    setAvailable(rows => rows.filter(row => row.id !== draft.id));
    setStatus("پیش‌نویس بازیابی شد.");
  }
  return { available, status, clear, restore, remove };
}
export type { Draft };
