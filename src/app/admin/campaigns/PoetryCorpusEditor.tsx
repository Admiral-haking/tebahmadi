"use client";

import { useEffect, useState } from "react";
import { corpusSchema, type PoetryCorpus } from "@/campaigns/poetry-schema";

type Editor = { version: number; corpus: PoetryCorpus; fingerprint: string;
  activeFingerprint: string; clearanceVersion: number };
type Edition = { _id: string; edition: string; count: number; publishedAt: string };
const url = "/api/admin/campaigns/poetry-corpus";

export default function PoetryCorpusEditor() {
  const [editor, setEditor] = useState<Editor>();
  const [number, setNumber] = useState(1);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reference, setReference] = useState("");
  const [approved, setApproved] = useState(false);
  const [history, setHistory] = useState<Edition[]>();
  const [historyPage, setHistoryPage] = useState(0);

  async function load() {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw Error("دریافت مجموعه ممکن نشد.");
    const data: Editor = await response.json();
    setEditor(data); setNumber(1); setDirty(false); setApproved(false); setReference("");
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function change(corpus: PoetryCorpus) {
    if (!editor) return;
    setEditor({ ...editor, corpus }); setDirty(true); setApproved(false);
  }
  async function post(body: unknown) {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body) });
    if (!response.ok) throw Error(response.status === 409 ? "نسخه تغییر کرده است. مجموعه را دوباره دریافت کنید."
      : response.status === 400 ? "ساختار، شماره‌گذاری یا مشخصات مجموعه معتبر نیست."
      : "عملیات انجام نشد. اتصال و پشتیبانی تراکنش را بررسی کنید.");
    return response.json();
  }
  async function save() {
    if (!editor) return;
    setBusy(true); setMessage("");
    try {
      const parsed = corpusSchema.safeParse(editor.corpus);
      if (!parsed.success) throw Error("نسخه، منبع HTTPS، شماره‌های پیوسته و بیت‌های کامل را بررسی کنید.");
      const result = await post({ action: "draft", version: editor.version, corpus: parsed.data });
      setEditor({ ...editor, corpus: parsed.data, version: result.version, fingerprint: result.fingerprint });
      setDirty(false); setMessage("پیش‌نویس ذخیره شد. مجموعه عمومی تغییری نکرد.");
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  async function publish() {
    if (!editor || dirty || !approved || !reference.trim() ||
        !confirm("این نسخه از مجموعه با تأیید حقوق استفاده منتشر شود؟ جشنواره فعال نخواهد شد.")) return;
    setBusy(true); setMessage("");
    try {
      await post({ action: "publish", version: editor.version, clearanceVersion: editor.clearanceVersion,
        approved: true, reference });
      await load();
      window.dispatchEvent(new Event("poetry-clearance-changed"));
      setMessage("نسخه و تأیید حقوق آن ثبت شد. وضعیت جشنواره تغییر نکرد.");
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  async function importFile(file: File) {
    if (!editor) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw Error("حجم فایل بیش از حد مجاز است.");
      const parsed = corpusSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) throw Error("ساختار مجموعه معتبر نیست.");
      if (!confirm("پیش‌نویس فعلی در این صفحه جایگزین شود؟")) return;
      change(parsed.data); setNumber(1); setMessage("فایل در ویرایشگر باز شد. برای ثبت، پیش‌نویس را ذخیره کنید.");
    } catch (error) { setMessage(error instanceof SyntaxError ? "فایل JSON معتبر نیست." : (error as Error).message); }
  }
  async function historyAt(page: number) {
    setBusy(true);
    try {
      const response = await fetch(url + "?history=" + page, { cache: "no-store" });
      if (!response.ok) throw Error("دریافت تاریخچه ممکن نشد.");
      const data = await response.json();
      setHistory(data.editions); setHistoryPage(page);
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  async function restoreEdition(fingerprint: string) {
    if (!confirm("نسخه انتخاب‌شده جایگزین پیش‌نویس روی صفحه شود؟")) return;
    setBusy(true);
    try {
      const response = await fetch(url + "?edition=" + encodeURIComponent(fingerprint), { cache: "no-store" });
      if (!response.ok) throw Error("دریافت نسخه ممکن نشد.");
      const data = await response.json();
      change(corpusSchema.parse(data.corpus)); setNumber(1);
      setMessage("نسخه در پیش‌نویس باز شد. مجموعه عمومی تغییری نکرد.");
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  function download() {
    if (!editor) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(editor.corpus, null, 2)], { type: "application/json" }));
    link.download = "hafez-corpus.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const current = editor?.corpus.poems[number - 1];
  return <details dir="rtl" onToggle={event => {
    if (event.currentTarget.open && !editor) void load().catch(error => setMessage(error.message));
  }}>
    <summary>مدیریت متن و نسخه مجموعه حافظ</summary>
    <p>متن مستند و مشخصات منبع را در پیش‌نویس ویرایش کنید. انتشار نسخه به تأیید جداگانه حقوق نیاز دارد.</p>
    {editor && <fieldset disabled={busy}>
      <legend>پیش‌نویس مجموعه</legend>
      <label>نام نسخه<input value={editor.corpus.edition} maxLength={200}
        onChange={e => change({ ...editor.corpus, edition: e.target.value })} /></label>
      <label>نام منبع<input value={editor.corpus.attribution} maxLength={200}
        onChange={e => change({ ...editor.corpus, attribution: e.target.value })} /></label>
      <label>پیوند منبع<input type="url" value={editor.corpus.sourceUrl} maxLength={1000}
        onChange={e => change({ ...editor.corpus, sourceUrl: e.target.value })} /></label>
      <button type="button" onClick={download}>دریافت فایل مجموعه</button>
      <label>ورود فایل مجموعه JSON<input type="file" accept=".json,application/json" onChange={e => {
        const file = e.target.files?.[0]; e.target.value = ""; if (file) void importFile(file);
      }} /></label>
      <label>شماره غزل<input type="number" min={1} max={editor.corpus.poems.length} value={number}
        onChange={e => setNumber(Math.max(1, Math.min(editor.corpus.poems.length, Number(e.target.value) || 1)))} /></label>
      {current && <label>مصراع‌ها، هر مصراع در یک خط<textarea rows={12} value={current.lines.join("\n")}
        onChange={e => change({ ...editor.corpus, poems: editor.corpus.poems.map(p =>
          p.number === number ? { ...p, lines: e.target.value.split("\n") } : p) })} /></label>}
      <button type="button" disabled={editor.corpus.poems.length >= 2000} onClick={() => {
        const next = editor.corpus.poems.length + 1;
        change({ ...editor.corpus, poems: [...editor.corpus.poems, { number: next, lines: ["", ""] }] }); setNumber(next);
      }}>افزودن غزل</button>
      <button type="button" disabled={editor.corpus.poems.length <= 1} onClick={() => {
        if (!confirm("این غزل حذف و شماره غزل‌های بعدی در پیش‌نویس تغییر کند؟")) return;
        const poems = editor.corpus.poems.filter(p => p.number !== number).map((p, i) => ({ ...p, number: i + 1 }));
        change({ ...editor.corpus, poems }); setNumber(Math.min(number, poems.length));
      }}>حذف از پیش‌نویس</button>
      <p>{dirty ? "تغییرات ذخیره نشده است." : "پیش‌نویس ذخیره شده است."}</p>
      <button type="button" disabled={!dirty && editor.version > 0} onClick={() => void save()}>ذخیره پیش‌نویس</button>
      <button type="button" onClick={() => {
        if (dirty && !confirm("تغییرات ذخیره نشده کنار گذاشته شود؟")) return;
        void load().catch(error => setMessage(error.message));
      }}>دریافت دوباره</button>
      <fieldset>
        <legend>تاریخچه نسخه‌های منتشرشده</legend>
        <button type="button" onClick={() => void restoreEdition("builtin")}>بازگردانی نسخه پیش‌فرض به پیش‌نویس</button>
        <button type="button" onClick={() => void historyAt(0)}>دریافت تاریخچه</button>
        {history && <>
          {!history.length && <p>نسخه بایگانی‌شده‌ای در این صفحه نیست.</p>}
          <ul>{history.map(item => <li key={item._id}>
            {item.edition} · {item.count.toLocaleString("fa-IR")} غزل · {new Date(item.publishedAt).toLocaleDateString("fa-IR")}{" "}
            <button type="button" onClick={() => void restoreEdition(item._id)}>باز کردن در پیش‌نویس</button>
          </li>)}</ul>
          <button type="button" disabled={historyPage === 0} onClick={() => void historyAt(historyPage - 1)}>صفحه قبل</button>
          <button type="button" disabled={history.length < 50} onClick={() => void historyAt(historyPage + 1)}>صفحه بعد</button>
        </>}
      </fieldset>
      <fieldset disabled={dirty || !editor.version}>
        <legend>انتشار مجموعه و تأیید حقوق</legend>
        <p>اثر تغییر متن یا منبع بر تعبیرهای قبلی اعمال نمی‌شود. تنظیم تعبیرها برای نسخه تازه جداگانه است.</p>
        <label>مرجع مجوز استفاده تجاری<input value={reference} maxLength={500}
          onChange={e => setReference(e.target.value)} /></label>
        <label><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} />
          حقوق استفاده از همین نسخه بررسی و تأیید شده است</label>
        <button type="button" disabled={!approved || !reference.trim()} onClick={() => void publish()}>
          انتشار نسخه تأییدشده
        </button>
      </fieldset>
    </fieldset>}
    {!editor && <button type="button" onClick={() => void load().catch(error => setMessage(error.message))}>دریافت مجموعه</button>}
    <p role="status">{message}</p>
  </details>;
}
