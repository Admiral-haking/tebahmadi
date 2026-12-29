"use client";

import { DateTime } from "luxon";
import { useEffect, useMemo, useState } from "react";
import {
  campaignBriefSchema,
  campaignBriefDraftSchema,
  newCampaignBrief,
  toCampaignDefinition,
  toCampaignEditorDefinition,
  fromCampaignDefinition,
  type CampaignBriefDraft,
  type CampaignReward,
} from "@/campaigns/brief";
import { fields, operators } from "@/campaigns/definition";
import type { Definition } from "@/campaigns/definition";
import { blank } from "@/campaigns/templates";
import type { Targeting } from "@/campaigns/targeting";
import VariantPicker from "./VariantPicker";
import TargetingEditor from "./TargetingEditor";
import AppearanceEditor from "./AppearanceEditor";
import LandingInformationEditor from "./LandingInformationEditor";
import Operations from "./Operations";
import { useEditorDrafts, type Draft } from "./useEditorDrafts";
import css from "./builder.module.css";

const zone = "Asia/Tehran";
const steps = ["مشخصات", "مخاطب و نمایش", "قیمت و جایزه", "آزمایش و ذخیره"];
const rewardNames: Record<CampaignReward["kind"], string> = {
  catalog: "کالای فروشگاه",
  custom: "گیفت دستی",
  fixed: "تخفیف مبلغی",
  percent: "تخفیف درصدی",
  shipping: "ارسال رایگان",
  message: "پیام به مشتری",
};
const copyFields = [
  ["intro", "مقدمه"], ["wish", "متن نیت"], ["read", "دکمه فال"],
  ["again", "تکرار فال"], ["reflection", "عنوان تعبیر"], ["closing", "پیام پایانی"],
] as const;

type Group = CampaignBriefDraft["groups"][number];
type Condition = CampaignReward["conditions"][number];
type Summary = { _id: string; title: string; version: number; live: number | null };
type Preview = {
  result: {
    active: boolean;
    trace: { id: string; title: string; reason: string; checks: { pass: boolean }[] }[];
    payable: number;
    effects: { title: string; action: string; amount: number }[];
    selectionRequirements: { title: string; minimum: number }[];
    unavailableRequirements: { title: string; reason: string }[];
  };
  rewards: { title: string; action: string; amount: number; quantity: number; gift?: string; giftStock: number }[];
  choices: { title: string; action: string; gift?: string; quantity: number }[];
};

function uid(prefix: string) {
  return prefix + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
}
function fresh() {
  return newCampaignBrief("campaign-" + crypto.randomUUID().slice(0, 8));
}
function amount(value: string) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}
function localDate(value: string | null) {
  return value ? DateTime.fromISO(value).setZone(zone).toFormat("yyyy-MM-dd'T'HH:mm") : "";
}
function isoDate(value: string) {
  return value ? DateTime.fromISO(value, { zone }).toUTC().toISO() : null;
}
function errorText(error: unknown) {
  if (error instanceof Error && "issues" in error) {
    const issues = (error as Error & { issues?: { path: PropertyKey[]; message: string }[] }).issues ?? [];
    return issues.slice(0, 4).map((issue) => `${issue.path.join(" · ") || "اطلاعات"} ${issue.message}`).join("، ");
  }
  return error instanceof Error ? error.message : "عملیات انجام نشد.";
}
async function request<T>(query = "", body?: unknown): Promise<T> {
  const response = await fetch("/api/admin/campaigns" + query, body === undefined
    ? { cache: "no-store" }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "درخواست انجام نشد.");
  return data;
}

export default function CampaignBuilder() {
  const [draft, setDraft] = useState<CampaignBriefDraft>(fresh);
  const [saved, setSaved] = useState<Summary[]>([]);
  const [version, setVersion] = useState(0);
  const [admin, setAdmin] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [sample, setSample] = useState({ subtotal: "", quantity: "", budget: "", shipping: "", at: "" });
  const [previewError, setPreviewError] = useState("");
  const autosaveData = useMemo(() => {
    try { return toCampaignEditorDefinition(draft); }
    catch { return blank; }
  }, [draft]);
  const autosaveReady = useMemo(() => campaignBriefDraftSchema.safeParse(draft).success, [draft]);
  const drafts = useEditorDrafts(admin, dirty && autosaveReady, autosaveData, version);

  const mutate = (change: (copy: CampaignBriefDraft) => void) => {
    setDraft((current) => {
      const copy = structuredClone(current);
      change(copy);
      return copy;
    });
    setDirty(true);
    setPreview(null);
    setPreviewError("");
  };

  async function refresh() {
    const data = await request<{ admin: boolean; result: Summary[] }>("?page=0");
    setAdmin(data.admin);
    setSaved(data.result);
  }
  useEffect(() => {
    void refresh().catch((error) => setNotice(errorText(error)));
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function startNew() {
    if (dirty && !confirm("تغییرهای ذخیره‌نشده کنار گذاشته شوند؟")) return;
    void drafts.clear();
    setDraft(fresh()); setVersion(0); setDirty(false); setActiveStep(0); setPreview(null); setNotice("");
  }
  async function openCampaign(item: Summary) {
    if (dirty && !confirm("تغییرهای ذخیره‌نشده کنار گذاشته شوند؟")) return;
    setBusy(true); setNotice("");
    try {
      const response = await request<{ result: { data: Definition; version: number } }>(`?slug=${encodeURIComponent(item._id)}&version=${item.version}`);
      const converted = fromCampaignDefinition(response.result.data);
      if (!converted.ok) {
        setNotice(converted.reason + " این نسخه را از ویرایشگر پیشرفته باز کنید.");
        return;
      }
      await drafts.clear();
      setDraft(converted.brief);
      setVersion(response.result.version);
      setDirty(false);
      setActiveStep(0);
      setPreview(null);
    } catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function save() {
    setBusy(true); setNotice("");
    try {
      const data = toCampaignDefinition(draft);
      const response = await request<{ result: { version: number } }>("", {
        operation: "save", expected: version, data,
      });
      await drafts.clear();
      setVersion(response.result.version);
      setDirty(false);
      await refresh();
      setNotice(`پیش‌نویس نسخهٔ ${response.result.version.toLocaleString("fa-IR")} ذخیره شد.`);
    } catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  async function simulate() {
    setBusy(true); setPreview(null); setPreviewError("");
    try {
      const data = toCampaignDefinition(draft);
      const inputs = [sample.subtotal, sample.quantity, sample.budget, sample.shipping];
      if (inputs.some((value) => !value.trim()) || !sample.at) {
        throw new Error("مبلغ سبد، تعداد، بودجهٔ نمونه، هزینهٔ ارسال و زمان آزمایش را کامل کنید.");
      }
      const values = inputs.map(amount);
      if (values.some((value) => value === undefined)) {
        throw new Error("مقادیر نمونه باید عدد صحیح و نامنفی باشند.");
      }
      const response = await request<{ result: Preview }>("", {
        operation: "preview", data, version, amount: values[0], quantity: values[1],
        budget: values[2], shipping: values[3], at: isoDate(sample.at),
      });
      setPreview(response.result);
    } catch (error) { setPreviewError(errorText(error)); }
    finally { setBusy(false); }
  }

  const definitionCheck = useMemo(() => campaignBriefSchema.safeParse(draft), [draft]);
  const isDefinitionValid = definitionCheck.success;
  return <main className={css.page} dir="rtl">
    <header className={css.top}>
      <div>
        <p className={css.eyebrow}>مدیریت فروش و پیشنهادها</p>
        <h1>ساخت و مدیریت جشنواره</h1>
        <p>شرط خرید، جایزه و زمان را تعریف کنید. قبل از ذخیره، نتیجه را با سبد نمونه بسنجید.</p>
      </div>
      <div className={css.topActions}>
        <a className={css.secondary} href="/admin/campaigns/advanced">ویرایشگر تخصصی</a>
        <button type="button" className={css.primary} onClick={startNew}>جشنوارهٔ تازه</button>
      </div>
    </header>

    <section className={css.saved} aria-label="جشنواره‌های ذخیره‌شده">
      <div className={css.savedHeader}><h2>جشنواره‌های ذخیره‌شده</h2><button type="button" onClick={() => void refresh()}>تازه‌سازی</button></div>
      {saved.length ? <div className={css.savedList}>{saved.map((item) => <button type="button" key={item._id}
        className={`${css.savedItem} ${draft.slug === item._id ? css.savedSelected : ""}`} onClick={() => void openCampaign(item)}>
        <strong>{item.title}</strong><span>نسخه {item.version.toLocaleString("fa-IR")}</span>
        <small>{item.live ? "اطلاع‌رسانی منتشرشده" : "پیش‌نویس"}</small>
      </button>)}</div> : <p className={css.empty}>هنوز جشنواره‌ای ثبت نشده است. برای شروع «جشنوارهٔ تازه» را بزنید.</p>}
      {admin && <details className={css.recovery}>
        <summary>پیش‌نویس‌های خودکار · {drafts.available.length.toLocaleString("fa-IR")}</summary>
        {drafts.status && <p role="status">{drafts.status}</p>}
        {drafts.available.length > 0 ? drafts.available.map((item: Draft) => <div className={css.recoveryRow} key={item.id}>
          <span>{item.data.title || "بدون نام"} · {new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: zone }).format(new Date(item.updated))}</span>
          <button type="button" onClick={() => {
            if (dirty && !confirm("تغییرهای فعلی با پیش‌نویس بازیابی‌شده جایگزین شوند؟")) return;
            const converted = fromCampaignDefinition(item.data);
            if (!converted.ok) { setNotice(converted.reason); return; }
            void drafts.restore(item).then(() => {
              setDraft(converted.brief); setVersion(item.base); setDirty(true); setActiveStep(0); setPreview(null);
              setNotice("پیش‌نویس خودکار بازیابی شد.");
            }).catch((error) => setNotice(errorText(error)));
          }}>بازیابی</button>
          <button type="button" className={css.deleteButton} onClick={() => void drafts.remove(item).catch((error) => setNotice(errorText(error)))}>حذف</button>
        </div>) : <p className={css.empty}>پیش‌نویس بازیابی‌پذیری وجود ندارد.</p>}
      </details>}
    </section>

    <section className={css.editor} aria-busy={busy}>
      <div className={css.editorHeader}>
        <div><p className={css.eyebrow}>{version ? `نسخهٔ ${version.toLocaleString("fa-IR")}` : "پیش‌نویس تازه"}</p>
          <h2>{draft.title || "جشنوارهٔ بدون نام"}</h2></div>
        <span className={dirty ? css.unsaved : css.savedState}>{dirty ? "تغییر ذخیره‌نشده" : version ? "ذخیره‌شده" : "پیش‌نویس تازه"}</span>
      </div>
      <nav className={css.steps} aria-label="مراحل تعریف جشنواره">
        {steps.map((step, index) => <button type="button" key={step} aria-current={activeStep === index ? "step" : undefined}
          className={activeStep === index ? css.stepActive : ""} onClick={() => setActiveStep(index)}>
          <span>{(index + 1).toLocaleString("fa-IR")}</span>{step}
        </button>)}
      </nav>

      <fieldset disabled={busy} className={css.form}>
        {activeStep === 0 && <section className={css.stepPanel}>
          <h3>مشخصات و بازهٔ جشنواره</h3>
          <p>شناسه پس از ذخیره ثابت می‌ماند. زمان‌ها با ساعت تهران ثبت می‌شوند.</p>
          <div className={css.fields}>
            <label>نام جشنواره<input maxLength={180} value={draft.title} onChange={(event) => mutate((copy) => { copy.title = event.target.value; })} placeholder="نامی که در پنل می‌بینید" /></label>
            <label>شناسهٔ لاتین<input dir="ltr" disabled={version > 0} maxLength={48} value={draft.slug} onChange={(event) => mutate((copy) => { copy.slug = event.target.value; })} /></label>
            <label className={css.wide}>پیام اصلی<input maxLength={180} value={draft.headline} onChange={(event) => mutate((copy) => { copy.headline = event.target.value; })} placeholder="پیام کوتاهی که مشتری می‌بیند" /></label>
            <label>شروع<input type="datetime-local" value={localDate(draft.start)} onChange={(event) => mutate((copy) => { copy.start = isoDate(event.target.value); })} /></label>
            <label>پایان<input type="datetime-local" value={localDate(draft.end)} onChange={(event) => mutate((copy) => { copy.end = isoDate(event.target.value); })} /></label>
          </div>
          <aside className={css.hint}>برای فعال‌سازی مالی، هر دو زمان آغاز و پایان باید مشخص باشند.</aside>
        </section>}

        {activeStep === 1 && <section className={css.stepPanel}>
          <h3>چه کسانی و کجا جشنواره را می‌بینند؟</h3>
          <p>اگر محدودیتی نگذارید، قانون‌ها می‌توانند برای همهٔ مشتری‌ها بررسی شوند.</p>
          <TargetingEditor value={draft.targeting} onChange={(target) => mutate((copy) => { copy.targeting = target; })} />
          <div className={css.fields}>
            <label className={css.check}><input type="checkbox" checked={draft.homeBanner === true} onChange={(event) => mutate((copy) => {
              copy.homeBanner = event.target.checked;
              if (event.target.checked && !copy.bannerLabel) copy.bannerLabel = "مشاهدهٔ جشنواره";
            })} /> نمایش بنر در صفحهٔ اصلی</label>
            {draft.homeBanner && <label>عنوان پیوند بنر<input value={draft.bannerLabel ?? ""} onChange={(event) => mutate((copy) => { copy.bannerLabel = event.target.value; })} /></label>}
            <label className={css.check}><input type="checkbox" checked={draft.floatingButton === true} onChange={(event) => mutate((copy) => { copy.floatingButton = event.target.checked; })} /> نمایش دکمهٔ شناور جشنواره</label>
          </div>
          <details className={css.details}><summary>ظاهر و متن صفحهٔ جشنواره</summary>
            <AppearanceEditor value={draft.appearance} onChange={(value) => mutate((copy) => { copy.appearance = value; })} />
            <LandingInformationEditor value={draft.information} onChange={(value) => mutate((copy) => { copy.information = value; })} />
          </details>
          {draft.slug === "yalda" && <details className={css.details}><summary>محتوای ویژهٔ یلدا</summary>
            <label className={css.check}><input type="checkbox" checked={draft.requireFortune === true} onChange={(event) => mutate((copy) => { copy.requireFortune = event.target.checked; })} /> شرط دریافت فال برای دسترسی به مزایا</label>
            <label>سقف دریافت فال<input type="number" min="1" max="1000" value={draft.maxReadings ?? ""} onChange={(event) => mutate((copy) => {
              if (!event.target.value) delete copy.maxReadings;
              else copy.maxReadings = Number(event.target.value);
            })} /></label>
            <button type="button" onClick={() => mutate((copy) => { copy.copy = copy.copy ? undefined : {
              intro: "", wish: "", read: "", again: "", reflection: "", closing: "",
            }; })}>{draft.copy ? "حذف متن‌های فال" : "افزودن متن‌های فال"}</button>
            {draft.copy && <div className={css.fields}>{copyFields.map(([key, label]) => <label key={key}>{label}
              <input value={draft.copy?.[key] ?? ""} onChange={(event) => mutate((copy) => { if (copy.copy) copy.copy[key] = event.target.value; })} />
            </label>)}</div>}
          </details>}
        </section>}

        {activeStep === 2 && <section className={css.stepPanel}>
          <h3>قیمت ویژه و جایزه‌ها</h3>
          <p>قیمت عادی کالا را تغییر نمی‌دهید. مبلغی که اینجا می‌گذارید فقط در محدودهٔ همین جشنواره بررسی می‌شود.</p>
          <details className={css.details} open={draft.prices.length > 0}>
            <summary>قیمت جشنواره برای کالاها · {draft.prices.length.toLocaleString("fa-IR")}</summary>
            <VariantPicker allowMeasured add={(name, sku) => mutate((copy) => {
              if (copy.prices.some((row) => row.sku === sku)) return;
              copy.prices.push({ id: uid("p"), sku, name, price: null });
            })} />
            {draft.prices.map((row, index) => <div className={css.priceRow} key={row.id}>
              <strong>{row.name}</strong><code>{row.sku}</code>
              <label>قیمت جشنواره (تومان)<input type="number" min="0" value={row.price ?? ""} onChange={(event) => mutate((copy) => {
                copy.prices[index].price = event.target.value === "" ? null : Number(event.target.value);
              })} /></label>
              <button type="button" onClick={() => mutate((copy) => { copy.prices.splice(index, 1); })}>حذف</button>
            </div>)}
            <label>سقف هزینهٔ ارسال جشنواره (تومان)<input type="number" min="0" value={draft.freight ?? ""} placeholder="خالی یعنی محاسبهٔ عادی ارسال" onChange={(event) => mutate((copy) => { copy.freight = event.target.value === "" ? null : Number(event.target.value); })} /></label>
          </details>
          <RewardComposer draft={draft} mutate={mutate} />
          <details className={css.details}><summary>محصولات برگزیده در صفحهٔ جشنواره · {(draft.featuredSkus ?? []).length.toLocaleString("fa-IR")}</summary>
            <VariantPicker add={(name, sku) => mutate((copy) => {
              const rows = copy.featuredSkus ?? [];
              if (!rows.includes(sku) && rows.length < 12) copy.featuredSkus = [...rows, sku];
            })} />
            {(draft.featuredSkus ?? []).map((sku) => <div className={css.inlineRow} key={sku}><code>{sku}</code>
              <button type="button" onClick={() => mutate((copy) => { copy.featuredSkus = copy.featuredSkus?.filter((item) => item !== sku); })}>برداشتن از صفحه</button>
            </div>)}
          </details>
        </section>}

        {activeStep === 3 && <section className={css.stepPanel}>
          <h3>آزمایش نتیجه و ذخیره</h3>
          <p>مقادیر نمونه فقط برای پیش‌نمایش‌اند و در سفارش مشتری ذخیره نمی‌شوند.</p>
          {!definitionCheck.success && <ul className={css.validation} aria-label="موارد ناقص جشنواره">
            {definitionCheck.error.issues.slice(0, 8).map((issue, index) => <li key={`${issue.path.join("-")}-${index}`}>{issue.message}</li>)}
          </ul>}
          <div className={css.fields}>
            <label>جمع کالاهای سبد (تومان)<input type="number" min="0" value={sample.subtotal} onChange={(event) => setSample((old) => ({ ...old, subtotal: event.target.value }))} /></label>
            <label>تعداد کالاها<input type="number" min="0" value={sample.quantity} onChange={(event) => setSample((old) => ({ ...old, quantity: event.target.value }))} /></label>
            <label>بودجهٔ نمونه (تومان)<input type="number" min="0" value={sample.budget} onChange={(event) => setSample((old) => ({ ...old, budget: event.target.value }))} /></label>
            <label>هزینهٔ ارسال (تومان)<input type="number" min="0" value={sample.shipping} onChange={(event) => setSample((old) => ({ ...old, shipping: event.target.value }))} /></label>
            <label>زمان مورد آزمایش<input type="datetime-local" value={sample.at} onChange={(event) => setSample((old) => ({ ...old, at: event.target.value }))} /></label>
          </div>
          <div className={css.actionRow}>
            <button className={css.secondary} type="button" disabled={!isDefinitionValid || busy} onClick={() => void simulate()}>محاسبهٔ نمونه</button>
            <button className={css.primary} type="button" disabled={busy} onClick={() => void save()}>{version ? "ذخیرهٔ نسخهٔ تازه" : "ذخیرهٔ پیش‌نویس"}</button>
          </div>
          {previewError && <p className={css.error} role="alert">{previewError}</p>}
          {preview && <PreviewCard preview={preview} />}
          <details className={css.details}>
            <summary>وضعیت فعال‌سازی مالی و گزارش سفارش‌ها</summary>
            {version > 0
              ? <Operations key={draft.slug + version} slug={draft.slug} version={version} targeted={Boolean(draft.targeting && Object.values(draft.targeting).some((rows) => rows.length))} hasGifts={draft.groups.some((group) => group.rewards.some((item) => item.kind === "catalog" || item.kind === "custom"))} />
              : <p>ابتدا پیش‌نویس را ذخیره کنید تا بررسی آمادگی مالی باز شود.</p>}
            {!admin && <p>فعال‌سازی مالی فقط برای مدیر فروشگاه در دسترس است.</p>}
          </details>
        </section>}
      </fieldset>

      {notice && <p className={notice.includes("ذخیره شد") ? css.success : css.status} role="status">{notice}</p>}
      <footer className={css.navigation}>
        <button type="button" className={css.secondary} disabled={activeStep === 0 || busy} onClick={() => setActiveStep((step) => Math.max(0, step - 1))}>مرحلهٔ قبل</button>
        <button type="button" className={css.primary} disabled={activeStep === steps.length - 1 || busy} onClick={() => setActiveStep((step) => Math.min(steps.length - 1, step + 1))}>مرحلهٔ بعد</button>
      </footer>
    </section>
  </main>;
}

function RewardComposer({ draft, mutate }: {
  draft: CampaignBriefDraft;
  mutate: (change: (copy: CampaignBriefDraft) => void) => void;
}) {
  const [groupTitle, setGroupTitle] = useState("");
  const [mode, setMode] = useState<"automatic" | "choice">("automatic");
  const [minimum, setMinimum] = useState("1");
  const [maximum, setMaximum] = useState("1");
  const [groupId, setGroupId] = useState("");
  const [kind, setKind] = useState<CampaignReward["kind"]>("catalog");
  const [rewardTitle, setRewardTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sku, setSku] = useState("");
  const [qty, setQty] = useState("1");
  const [cost, setCost] = useState("");
  const [retailValue, setRetailValue] = useState("");
  const [stock, setStock] = useState("");
  const [weightGrams, setWeightGrams] = useState("");
  const [fixedAmount, setFixedAmount] = useState("");
  const [percent, setPercent] = useState("");
  const [cap, setCap] = useState("");
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [conditionJoin, setConditionJoin] = useState<"all" | "any">("all");
  const [editing, setEditing] = useState("");
  const [message, setMessage] = useState("");

  function resetReward() {
    setRewardTitle(""); setDescription(""); setSku(""); setQty("1"); setCost(""); setRetailValue(""); setStock("");
    setWeightGrams(""); setFixedAmount(""); setPercent(""); setCap(""); setConditions([]);
    setConditionJoin("all"); setEditing(""); setMessage("");
  }
  function startGroup() {
    if (!groupTitle.trim()) { setMessage("نام این گروه جایزه را وارد کنید."); return; }
    const created: Group = mode === "choice"
      ? { id: uid("g"), title: groupTitle.trim(), mode, minimum: Number(minimum), maximum: Number(maximum), rewards: [] }
      : { id: uid("g"), title: groupTitle.trim(), mode, rewards: [] };
    if (mode === "choice" && (Number(minimum) < 1 || Number(maximum) < Number(minimum))) {
      setMessage("حداقل و حداکثر انتخاب را بررسی کنید."); return;
    }
    mutate((copy) => { copy.groups.push(created); });
    setGroupId(created.id); setGroupTitle(""); setMessage("");
  }
  function removeGroup(id: string) {
    mutate((copy) => { copy.groups = copy.groups.filter((group) => group.id !== id); });
    if (groupId === id) { setGroupId(""); resetReward(); }
  }
  function editReward(group: Group, item: CampaignReward) {
    setGroupId(group.id); setGroupTitle(group.title); setMode(group.mode);
    if (group.mode === "choice") { setMinimum(String(group.minimum)); setMaximum(String(group.maximum)); }
    setKind(item.kind); setRewardTitle(item.title); setDescription(item.description); setConditions(item.conditions);
    setConditionJoin(item.join); setEditing(item.id);
    if (item.kind === "catalog") { setSku(item.sku); setQty(String(item.quantity)); setCost(String(item.cost)); }
    if (item.kind === "custom") { setQty(String(item.quantity)); setCost(String(item.cost)); setRetailValue(item.retailValue === undefined ? "" : String(item.retailValue)); setStock(String(item.stock)); setWeightGrams(String(item.weightGrams)); }
    if (item.kind === "fixed") setFixedAmount(String(item.amount));
    if (item.kind === "percent") { setPercent(String(item.amount)); setCap(String(item.cap)); }
    setMessage("");
  }
  function addReward() {
    if (!groupId || !rewardTitle.trim()) { setMessage("گروه و عنوان جایزه را کامل کنید."); return; }
    const common = { id: editing || uid("r"), title: rewardTitle.trim(), description: description.trim(), conditions, join: conditionJoin };
    let item: CampaignReward;
    if (kind === "catalog") {
      const quantity = amount(qty), supplyCost = amount(cost);
      if (!sku.trim() || quantity === undefined || quantity < 1 || supplyCost === undefined) { setMessage("کالا، تعداد و هزینهٔ تأمین معتبر را وارد کنید."); return; }
      item = { ...common, kind, sku: sku.trim(), quantity, cost: supplyCost };
    } else if (kind === "custom") {
      const quantity = amount(qty), supplyCost = amount(cost), initialStock = amount(stock), grams = amount(weightGrams);
      const retail = retailValue.trim() ? amount(retailValue) : undefined;
      if (quantity === undefined || quantity < 1 || supplyCost === undefined || supplyCost < 1 || initialStock === undefined || grams === undefined || grams < 1) {
        setMessage("تعداد، هزینه، موجودی و وزن گیفت دستی را کامل کنید."); return;
      }
      if (retailValue.trim() && retail === undefined) { setMessage("ارزش هدیه را به‌صورت مبلغ معتبر وارد کنید."); return; }
      item = { ...common, kind, quantity, cost: supplyCost, stock: initialStock, weightGrams: grams,
        ...(retail === undefined ? {} : { retailValue: retail }) };
    } else if (kind === "fixed") {
      const value = amount(fixedAmount);
      if (value === undefined || value < 1) { setMessage("مبلغ تخفیف را وارد کنید."); return; }
      item = { ...common, kind, amount: value };
    } else if (kind === "percent") {
      const value = amount(percent), maximumDiscount = amount(cap);
      if (value === undefined || value < 1 || value > 100 || maximumDiscount === undefined || maximumDiscount < 1) {
        setMessage("درصد تخفیف و سقف مبلغ آن را کامل کنید."); return;
      }
      item = { ...common, kind, amount: value, cap: maximumDiscount, base: "subtotal" };
    } else item = { ...common, kind };

    mutate((copy) => {
      const group = copy.groups.find((row) => row.id === groupId);
      if (!group) return;
      const at = group.rewards.findIndex((row) => row.id === item.id);
      if (at >= 0) group.rewards[at] = item;
      else group.rewards.push(item);
    });
    resetReward();
  }
  function changeGroupMode(group: Group, nextMode: "automatic" | "choice") {
    mutate((copy) => {
      const index = copy.groups.findIndex((row) => row.id === group.id);
      if (index < 0) return;
      const rewards = copy.groups[index].rewards;
      copy.groups[index] = nextMode === "choice"
        ? { id: group.id, title: group.title, mode: "choice", minimum: 1, maximum: Math.max(1, rewards.length), rewards }
        : { id: group.id, title: group.title, mode: "automatic", rewards };
    });
  }

  return <div className={css.rewardSection}>
    <h4>شرط‌ها و جایزه‌ها</h4>
    <p>هر جایزه می‌تواند شرط جدا داشته باشد. شرط‌ها با «همه» یا «حداقل یکی» ارزیابی می‌شوند.</p>
    {draft.groups.map((group) => <article className={css.groupCard} key={group.id}>
      <div className={css.groupTop}>
        <label>نام گروه<input value={group.title} onChange={(event) => mutate((copy) => {
          const current = copy.groups.find((row) => row.id === group.id); if (current) current.title = event.target.value;
        })} /></label>
        <label>اعطای جایزه<select value={group.mode} onChange={(event) => changeGroupMode(group, event.target.value as "automatic" | "choice")}>
          <option value="automatic">جایزه‌های واجدشرایط خودکار داده شوند</option>
          <option value="choice">مشتری انتخاب کند</option>
        </select></label>
        {group.mode === "choice" && <>
          <label>حداقل انتخاب<input type="number" min="1" max={group.rewards.length || 1} value={group.minimum} onChange={(event) => mutate((copy) => {
            const current = copy.groups.find((row) => row.id === group.id); if (current?.mode === "choice") current.minimum = Number(event.target.value);
          })} /></label>
          <label>حداکثر انتخاب<input type="number" min="1" max={group.rewards.length || 1} value={group.maximum} onChange={(event) => mutate((copy) => {
            const current = copy.groups.find((row) => row.id === group.id); if (current?.mode === "choice") current.maximum = Number(event.target.value);
          })} /></label>
        </>}
        <button type="button" className={css.deleteButton} onClick={() => removeGroup(group.id)}>حذف گروه</button>
      </div>
      <div className={css.rewardList}>{group.rewards.map((item) => <div className={css.rewardCard} key={item.id}>
        <div><strong>{item.title}</strong><span>{rewardNames[item.kind]}</span>
          {item.kind === "catalog" && <small>{item.sku} · تعداد {item.quantity.toLocaleString("fa-IR")}</small>}
          {item.kind === "custom" && <small>موجودی {item.stock.toLocaleString("fa-IR")} · تعداد {item.quantity.toLocaleString("fa-IR")}</small>}
          {item.conditions.length > 0 && <small>{item.conditions.map((rule) => `${fields[rule.field]} ${operators[rule.operator]} ${rule.value.toLocaleString("fa-IR")}`).join(item.join === "all" ? " و " : " یا ")}</small>}
          {!item.conditions.length && <small>بدون شرط جداگانه</small>}
        </div>
        <button type="button" onClick={() => editReward(group, item)}>ویرایش</button>
        <button type="button" className={css.deleteButton} onClick={() => mutate((copy) => {
          const current = copy.groups.find((row) => row.id === group.id); if (current) current.rewards = current.rewards.filter((row) => row.id !== item.id);
        })}>حذف</button>
      </div>)}</div>
      {!group.rewards.length && <p className={css.hint}>هنوز جایزه‌ای به این گروه اضافه نشده است.</p>}
    </article>)}

    <section className={css.addGroup}>
      <h5>افزودن گروه جایزه</h5>
      <div className={css.fields}>
        <label>نام گروه<input value={groupTitle} onChange={(event) => setGroupTitle(event.target.value)} placeholder="مثلاً هدیهٔ خرید بالای مبلغ مشخص" /></label>
        <label>روش اعطا<select value={mode} onChange={(event) => setMode(event.target.value as "automatic" | "choice")}>
          <option value="automatic">اعطای خودکار</option><option value="choice">انتخاب مشتری</option>
        </select></label>
        {mode === "choice" && <>
          <label>حداقل انتخاب<input type="number" min="1" value={minimum} onChange={(event) => setMinimum(event.target.value)} /></label>
          <label>حداکثر انتخاب<input type="number" min="1" value={maximum} onChange={(event) => setMaximum(event.target.value)} /></label>
        </>}
      </div>
      <button type="button" className={css.secondary} onClick={startGroup}>ساخت گروه</button>
    </section>

    {groupId && <section className={css.addReward}>
      <div className={css.groupTop}><h5>{editing ? "ویرایش جایزه" : "افزودن جایزه"}</h5><button type="button" onClick={resetReward}>پاک‌کردن فرم</button></div>
      <div className={css.fields}>
        <label>نوع جایزه<select value={kind} onChange={(event) => setKind(event.target.value as CampaignReward["kind"])}>
          {Object.entries(rewardNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select></label>
        <label>عنوان برای مشتری<input value={rewardTitle} onChange={(event) => setRewardTitle(event.target.value)} /></label>
        <label className={css.wide}>توضیح کوتاه<input value={description} onChange={(event) => setDescription(event.target.value)} /></label>
        {(kind === "catalog" || kind === "custom") && <label>تعداد در سفارش<input type="number" min="1" max="1000" value={qty} onChange={(event) => setQty(event.target.value)} /></label>}
        {kind === "catalog" && <>
          <VariantPicker add={(name, selectedSku) => { setSku(selectedSku); setRewardTitle((current) => current || name); }} />
          <label>شناسهٔ تنوع<input value={sku} readOnly /></label>
          <label>هزینهٔ تأمین هر واحد (تومان)<input type="number" min="0" value={cost} onChange={(event) => setCost(event.target.value)} /></label>
        </>}
        {kind === "custom" && <>
          <label>موجودی اولیه<input type="number" min="0" value={stock} onChange={(event) => setStock(event.target.value)} /></label>
          <label>هزینهٔ تأمین هر واحد (تومان)<input type="number" min="1" value={cost} onChange={(event) => setCost(event.target.value)} /></label>
          <label>ارزش هر هدیه (اختیاری، تومان)<input type="number" min="0" value={retailValue} onChange={(event) => setRetailValue(event.target.value)} /></label>
          <label>وزن هر هدیه (گرم)<input type="number" min="1" max="50000" value={weightGrams} onChange={(event) => setWeightGrams(event.target.value)} /></label>
        </>}
        {kind === "fixed" && <label>تخفیف مبلغی (تومان)<input type="number" min="1" value={fixedAmount} onChange={(event) => setFixedAmount(event.target.value)} /></label>}
        {kind === "percent" && <>
          <label>درصد تخفیف<input type="number" min="1" max="100" value={percent} onChange={(event) => setPercent(event.target.value)} /></label>
          <label>سقف تخفیف (تومان)<input type="number" min="1" value={cap} onChange={(event) => setCap(event.target.value)} /></label>
        </>}
      </div>
      <div className={css.conditionBox}>
        <div className={css.groupTop}><h6>شرط این جایزه</h6><label>ترکیب شرط‌ها<select value={conditionJoin} onChange={(event) => setConditionJoin(event.target.value as "all" | "any")}>
          <option value="all">همه برقرار باشند</option><option value="any">حداقل یکی برقرار باشد</option>
        </select></label></div>
        {conditions.map((rule, index) => <div className={css.conditionRow} key={`${index}-${rule.field}`}>
          <label>معیار<select value={rule.field} onChange={(event) => setConditions((current) => current.map((item, i) => i === index ? { ...item, field: event.target.value as Condition["field"] } : item))}>
            {Object.entries(fields).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>مقایسه<select value={rule.operator} onChange={(event) => setConditions((current) => current.map((item, i) => i === index ? { ...item, operator: event.target.value as Condition["operator"] } : item))}>
            {Object.entries(operators).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>{["subtotal", "eligible", "shipping", "spent", "budget"].includes(rule.field) ? "مبلغ به تومان" : rule.field === "weight" ? "وزن به گرم" : "تعداد"}
            <input type="number" min="0" value={rule.value} onChange={(event) => {
              const parsed = amount(event.target.value);
              if (parsed !== undefined) setConditions((current) => current.map((item, i) => i === index ? { ...item, value: parsed } : item));
            }} />
          </label>
          <button type="button" className={css.deleteButton} onClick={() => setConditions((current) => current.filter((_, i) => i !== index))}>حذف شرط</button>
        </div>)}
        <button type="button" className={css.secondary} disabled={conditions.length >= 16} onClick={() => setConditions((current) => [...current, { field: "subtotal", operator: "gte", value: 1 }])}>افزودن شرط</button>
      </div>
      <button type="button" className={css.primary} onClick={addReward}>{editing ? "ذخیرهٔ تغییر جایزه" : "افزودن جایزه به گروه"}</button>
      {message && <p className={css.error} role="alert">{message}</p>}
    </section>}
  </div>;
}

function PreviewCard({ preview }: { preview: Preview }) {
  const result = preview.result;
  return <article className={css.previewCard} aria-live="polite">
    <h4>{result.active ? "قانون‌ها در زمان نمونه فعال‌اند" : "قانون‌ها در زمان نمونه فعال نیستند"}</h4>
    <p>مبلغ قابل پرداخت نمونه <strong>{result.payable.toLocaleString("fa-IR")} تومان</strong></p>
    <div className={css.trace}>{result.trace.map((row) => <div key={row.id}>
      <span>{row.title}</span><strong>{row.reason}</strong>
    </div>)}</div>
    {preview.rewards.map((reward, index) => <p key={`${reward.title}-${index}`}>جایزهٔ واجدشرایط · {reward.title} · تعداد {reward.quantity.toLocaleString("fa-IR")}</p>)}
    {result.selectionRequirements.map((row) => <p key={row.title}>انتخاب مشتری · حداقل {row.minimum.toLocaleString("fa-IR")} · {row.title}</p>)}
    {result.unavailableRequirements.map((row) => <p className={css.error} key={row.title}>{row.title} · {row.reason}</p>)}
    {preview.choices.map((choice, index) => <p key={`${choice.title}-${index}`}>گزینهٔ مشتری · {choice.title}</p>)}
  </article>;
}
