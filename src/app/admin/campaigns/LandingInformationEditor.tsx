"use client";
import type { LandingInformation } from "@/campaigns/landing-information";

export default function LandingInformationEditor({ value, onChange }: {
  value?: LandingInformation; onChange: (value: LandingInformation | undefined) => void;
}) {
  const data = value ?? { terms: [], faq: [] };
  function change(fn: (draft: LandingInformation) => void) {
    const next = structuredClone(data);
    fn(next);
    onChange(next.terms.length || next.faq.length ? next : undefined);
  }
  return <details>
    <summary>شرایط و پرسش‌های متداول صفحه جشنواره</summary>
    <p>فقط متن‌های تأییدشده برای مشتریان را وارد کنید. این متن‌ها در صفحه عمومی نمایش داده می‌شوند.</p>
    <fieldset><legend>شرایط</legend>
      {data.terms.map((term, i) => <div key={i}>
        <label>بند {i + 1}<textarea maxLength={1200} value={term}
          onChange={e => change(d => { d.terms[i] = e.target.value; })} /></label>
        <button type="button" onClick={() => change(d => { d.terms.splice(i, 1); })}>حذف بند</button>
      </div>)}
      <button type="button" disabled={data.terms.length >= 20}
        onClick={() => change(d => { d.terms.push(""); })}>افزودن بند</button>
    </fieldset>
    <fieldset><legend>پرسش و پاسخ</legend>
      {data.faq.map((item, i) => <div key={i}>
        <label>پرسش {i + 1}<input maxLength={240} value={item.question}
          onChange={e => change(d => { d.faq[i].question = e.target.value; })} /></label>
        <label>پاسخ {i + 1}<textarea maxLength={1200} value={item.answer}
          onChange={e => change(d => { d.faq[i].answer = e.target.value; })} /></label>
        <button type="button" onClick={() => change(d => { d.faq.splice(i, 1); })}>حذف پرسش</button>
      </div>)}
      <button type="button" disabled={data.faq.length >= 30}
        onClick={() => change(d => { d.faq.push({ question: "", answer: "" }); })}>افزودن پرسش</button>
    </fieldset>
  </details>;
}
