"use client";
import { useState } from "react";
import type { LandingInformation } from "@/campaigns/landing-information";
import s from "./night.module.css";

export default function LandingInfo({ information, preview }: {
  information?: LandingInformation; preview: boolean;
}) {
  const [message, setMessage] = useState("");
  async function share() {
    const url = new URL("/yalda", window.location.origin).toString();
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setMessage("پیوند جشنواره کپی شد.");
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") setMessage("اشتراک‌گذاری در این مرورگر ممکن نشد.");
    }
  }
  const terms = information?.terms ?? [], faq = information?.faq ?? [];
  return <div className={s.landingInfo}>
    {terms.length > 0 && <section aria-labelledby="yalda-terms">
      <h2 id="yalda-terms">شرایط جشنواره</h2>
      <ul>{terms.map((term, i) => <li key={i}>{term}</li>)}</ul>
    </section>}
    {faq.length > 0 && <section aria-labelledby="yalda-faq">
      <h2 id="yalda-faq">پرسش‌های متداول</h2>
      {faq.map((item, i) => <details key={i}><summary>{item.question}</summary><p>{item.answer}</p></details>)}
    </section>}
    {!preview && <button type="button" onClick={() => void share()}>اشتراک‌گذاری جشنواره</button>}
    <p role="status">{message}</p>
  </div>;
}
