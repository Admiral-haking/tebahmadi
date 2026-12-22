"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/auth/auth-context";
import { useLoginDialog } from "@/auth/login-dialog";
import type { readFortune } from "@/campaigns/fortune";
import { appearanceStyle, defaultAppearance, type Appearance } from "@/campaigns/appearance";
import { useAmbientAudio } from "./useAmbientAudio";
import GiftArtwork from "./GiftArtwork";
import LandingInfo from "./LandingInfo";
import type { LandingInformation } from "@/campaigns/landing-information";
import s from "./night.module.css";

export default function Divan({
  slug,
  title,
  headline,
  copy,
  appearance = defaultAppearance,
  information,
  preview,
  requireFortune = false,
  children,
}: {
  slug: string;
  title: string;
  headline: string;
  copy: NonNullable<import("@/campaigns/definition").Definition["copy"]>;
  appearance?: Appearance;
  information?: LandingInformation;
  preview: boolean;
  requireFortune?: boolean;
  children?: ReactNode;
}) {
  const [poem, setPoem] = useState<ReturnType<typeof readFortune>>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [giftOpen, setGiftOpen] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [customArtFailed, setCustomArtFailed] = useState(false);
  const audio = useAmbientAudio(appearance.volume);
  const { user, status } = useAuth();
  const { openLogin } = useLoginDialog();
  const router = useRouter();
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
    const turning=poem || !appearance.motion || window.matchMedia("(prefers-reduced-motion: reduce)").matches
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
      poem.attribution ?? "گنجور · ویکی‌درج",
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
  async function continueToGifts() {
    if (claiming) return;
    setClaiming(true);
    setMessage("");
    try {
      const response = await fetch("/api/campaigns/yalda/claim", { method: "POST" });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setMessage(data?.error ?? "بررسی هدایا ممکن نشد.");
        return;
      }
      router.push("/cart?campaign=" + encodeURIComponent(slug));
    } catch {
      setMessage("بررسی هدایا ممکن نشد. دوباره تلاش کن.");
    } finally {
      setClaiming(false);
    }
  }
  return (
    <section className={s.night} dir="rtl" data-motion={appearance.motion ? "on" : "off"}
      style={appearanceStyle(appearance) as CSSProperties}>
      {preview && <small>پیش‌نمایش مدیریت</small>}
      {appearance.audioEnabled && <button className={s.audioButton} aria-pressed={audio.playing}
        onClick={() => void audio.toggle().catch(() => setMessage("پخش صدا در این مرورگر ممکن نشد."))}>
        {audio.playing ? "توقف صدای محیط" : "پخش صدای محیط"}
      </button>}
      <h1>{title}</h1>
      <p>{headline}</p>
      {!poem ? (
        <>
          <div className={s.table} aria-hidden="true">
            {/* The artwork is pre-encoded at both widths for direct, responsive delivery. */}
            <img className={s.tableArt} src={appearance.artworkId && !customArtFailed ? `/api/media/${appearance.artworkId}?type=mobile` : "/images/yalda-table-v2-720.webp"}
              srcSet={appearance.artworkId && !customArtFailed ? `/api/media/${appearance.artworkId}?type=mobile 720w, /api/media/${appearance.artworkId}?type=original 1440w` : "/images/yalda-table-v2-720.webp 720w, /images/yalda-table-v2-1440.webp 1440w"}
              sizes="(max-width: 520px) 100vw, (max-width: 900px) 90vw, 900px"
              width={1440} height={655} alt="" fetchPriority="high" onError={() => setCustomArtFailed(true)} />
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
          <a href={poem.sourceUrl ?? ("https://ganjoor.net/hafez/ghazal/sh" + poem.number)} rel="noopener noreferrer">
            {poem.attribution ?? "گنجور • ویکی‌درج"}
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
      {poem && copy.gift && <section className={s.giftSection} aria-label={copy.gift.title}>
        <p>{copy.gift.intro}</p>
        <GiftArtwork key={[appearance.giftClosedArtworkId, appearance.giftOpenArtworkId].join(":")}
          open={giftOpen} appearance={appearance} />
        {!giftOpen && <button aria-controls="yalda-gift-result"
          onClick={() => setGiftOpen(true)}>{copy.gift.open}</button>}
        <div id="yalda-gift-result" hidden={!giftOpen} className={s.giftResult}>
          <h2 tabIndex={-1} ref={giftHeading}>{copy.gift.title}</h2>
          <p>{preview ? "در پیش‌نمایش هدیه واقعی صادر نمی‌شود." : "هدایای قابل استفاده و شرایط آن‌ها پس از بررسی سبد مشخص می‌شوند."}</p>
          {!preview && (user
            ? requireFortune
              ? <button className={s.giftLink} disabled={claiming} onClick={() => void continueToGifts()}>{copy.gift.continue}</button>
              : <Link className={s.giftLink} href={"/cart?campaign=" + encodeURIComponent(slug)}>{copy.gift.continue}</Link>
            : <button disabled={status === "idle" || status === "loading"}
                onClick={() => openLogin(() => giftHeading.current?.focus())}>
                ورود برای بررسی هدایا
              </button>)}
        </div>
      </section>}
      <div role="status">{message}</div>
      {children}
      <LandingInfo information={information} preview={preview} />
    </section>
  );
}
