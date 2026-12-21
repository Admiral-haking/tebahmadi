"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/auth/auth-context";
import { useLoginDialog } from "@/auth/login-dialog";
import type { readFortune } from "@/campaigns/fortune";
import s from "./night.module.css";

export default function Divan({
  slug,
  title,
  headline,
  copy,
  preview,
}: {
  slug: string;
  title: string;
  headline: string;
  copy: NonNullable<import("@/campaigns/definition").Definition["copy"]>;
  preview: boolean;
}) {
  const [poem, setPoem] = useState<ReturnType<typeof readFortune>>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [giftOpen, setGiftOpen] = useState(false);
  const { user, status } = useAuth();
  const { openLogin } = useLoginDialog();
  const skip=useRef<(()=>void)|null>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const giftHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (giftOpen) giftHeading.current?.focus();
  }, [giftOpen]);
  useEffect(()=>{
    if (preview) return;
    void fetch(`/api/campaigns/${slug}/events`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({event:"landing_view"})}).catch(()=>{});
  },[slug, preview]);
  async function read() {
    const turning=poem || window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? Promise.resolve()
      : new Promise<void>(resolve=>{
          const timer=setTimeout(resolve,800);
          skip.current=()=>{clearTimeout(timer);resolve()};
        });
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/campaigns/yalda/fortune" + (preview ? "?preview=1" : ""), { method: "POST" });
      if (r.status === 429) {
        setMessage("تعداد درخواست‌های فال به سقف مجاز رسیده است.");
        return;
      }
      if (!r.ok) throw Error();
      const next=await r.json();
      await turning;
      setPoem(next);
      setGiftOpen(false);
      if (!preview) void fetch(`/api/campaigns/${slug}/events`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({event:"fortune_read"})}).catch(()=>{});
      requestAnimationFrame(() => result.current?.focus());
    } catch {
      setMessage("دریافت فال ممکن نشد. دوباره تلاش کن.");
    } finally {
      skip.current=null;
      setBusy(false);
    }
  }
  async function share(action: "copy" | "share" | "save") {
    if (!poem) return;
    const rows = [
      "غزل شمارهٔ " + poem.number.toLocaleString("fa-IR") + " حافظ",
      ...poem.lines,
      "گنجور · ویکی‌درج",
    ];
    const text = rows.join("\n");
    try {
      if (action === "share" && navigator.share)
        await navigator.share({ text });
      else if (action === "save") {
        await document.fonts.ready;
        const canvas = document.createElement("canvas");
        canvas.width = 1200;
        canvas.height = 160 + rows.length * 76;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#FFF4DD";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.direction = "rtl";
        ctx.textAlign = "center";
        ctx.font = "38px " + getComputedStyle(result.current!).fontFamily;
        ctx.fillStyle = "#8B1028";
        rows.forEach((row, i) => ctx.fillText(row, 600, 110 + i * 76, 1100));
        const a = document.createElement("a");
        a.download = "hafez-" + poem.number + ".png";
        a.href = canvas.toDataURL();
        a.click();
      } else {
        await navigator.clipboard.writeText(text);
        setMessage("متن غزل کپی شد.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setMessage("این امکان در مرورگر شما در دسترس نیست.");
    }
  }
  return (
    <section className={s.night} dir="rtl">
      {preview && <small>پیش‌نمایش مدیریت</small>}
      <h1>{title}</h1>
      <p>{headline}</p>
      {!poem ? (
        <>
          <div className={s.table} aria-hidden="true">
            <div className={s.book} data-opening={busy}>
              {busy && [0,1,2].map(n=><i key={n} style={{animationDelay:n*130+"ms"}}/>)}
              <span>
                ❧<br />
                دیوان
                <br />
                حافظ
                <br />❧
              </span>
            </div>
          </div>
          {busy && <button onClick={()=>skip.current?.()}>رد کردن پویانمایی</button>}
          <p>
            {copy.intro}
            <br />
            {copy.wish}
          </p>
        </>
      ) : (
        <article className={s.paper}>
          <h2 tabIndex={-1} ref={result}>
            غزل شمارهٔ {poem.number.toLocaleString("fa-IR")}
          </h2>
          {poem.lines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
          <a href={"https://ganjoor.net/hafez/ghazal/sh" + poem.number}>
            گنجور • ویکی‌درج
          </a>
          <h3>{copy.reflection}</h3>
          <p>{poem.reflection}</p>
          <strong>{copy.closing}</strong>
          <br />
          <button onClick={() => share("copy")}>کپی غزل</button>
          <button onClick={() => share("save")}>ذخیرهٔ تصویر</button>
          <button onClick={() => share("share")}>اشتراک‌گذاری</button>
        </article>
      )}
      <button disabled={busy} onClick={read}>
        {busy ? "در حال گشودن دیوان…" : poem ? copy.again : copy.read}
      </button>
      {poem && copy.gift && <section className={s.giftSection}>
        <p>{copy.gift.intro}</p>
        <div className={s.giftBox} data-open={giftOpen} aria-hidden="true">
          <span className={s.giftBody} /><span className={s.giftLid} />
        </div>
        {!giftOpen && <button aria-expanded={false} aria-controls="yalda-gift-result"
          onClick={() => setGiftOpen(true)}>{copy.gift.open}</button>}
        <div id="yalda-gift-result" hidden={!giftOpen} className={s.giftResult}>
          <h2 tabIndex={-1} ref={giftHeading}>{copy.gift.title}</h2>
          <p>{preview ? "در پیش‌نمایش هدیه واقعی صادر نمی‌شود." : "هدایای قابل استفاده و شرایط آن‌ها پس از بررسی سبد مشخص می‌شوند."}</p>
          {!preview && (user
            ? <Link className={s.giftLink} href={"/cart?campaign=" + encodeURIComponent(slug)}>{copy.gift.continue}</Link>
            : <button disabled={status === "idle" || status === "loading"}
                onClick={() => openLogin(() => giftHeading.current?.focus())}>
                ورود برای بررسی هدایا
              </button>)}
        </div>
      </section>}
      <div role="status">{message}</div>
    </section>
  );
}
