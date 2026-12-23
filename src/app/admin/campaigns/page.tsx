"use client";
import Poems from "./Poems";
import PoetryCorpusEditor from "./PoetryCorpusEditor";
import PoetryClearance from "./PoetryClearance";
import dynamic from "next/dynamic";
import VariantPicker from "./VariantPicker";
import Operations from "./Operations";
import RevisionReview from "./RevisionReview";
import AppearanceEditor from "./AppearanceEditor";
import LandingInformationEditor from "./LandingInformationEditor";
import TargetingEditor from "./TargetingEditor";
import GiftSelectionBuilder from "./GiftSelectionBuilder";
import FormulaEditor from "./FormulaEditor";
import WorkflowTransitionsEditor from "./WorkflowTransitionsEditor";
import { hasTargeting } from "@/campaigns/targeting";
import { useEditorDrafts, type Draft } from "./useEditorDrafts";
import { useEffect, useState } from "react";
import { DateTime } from "luxon";
import {
  fields,
  joins,
  math,
  operators,
  actions,
  policies,
  type Definition,
  type Scenario,
} from "@/campaigns/definition";
import { blank, yalda, emptyScenario, newRule } from "@/campaigns/templates";
import { buildYaldaCompleteDraft, buildYaldaRewardDraft, buildYaldaSaleDraft } from "@/campaigns/yalda-promotion";
import type { evaluate } from "@/campaigns/evaluate";
import css from "./studio.module.css";

const Workflow = dynamic(() => import("./Workflow"), { ssr: false });
type Output = ReturnType<typeof evaluate>;
type Summary = {
  _id: string;
  title: string;
  version: number;
  live: number | null;
};
type Revision = {
  version: number;
  data: Definition;
  operation: "save" | "pause" | "publish";
  created: string;
  actor: string;
  live: number | null;
};
const copyLabels = {
  intro: "مقدمه",
  wish: "متن نیت",
  read: "دکمه فال",
  again: "تکرار فال",
  reflection: "عنوان تعبیر",
  closing: "پیام پایانی",
};
const giftLabels = { intro: "پیام پیش از بازکردن هدیه", open: "دکمه بازکردن", title: "عنوان هدیه", continue: "دکمه بررسی سبد" };
function optionalAmount(
  label: string,
  value: number | null,
  set: (v: number | null) => void,
) {
  return (
    <label>
      {label}
      <input
        type="number"
        min="0"
        placeholder="تعیین نشده"
        value={value ?? ""}
        onChange={(e) =>
          set(e.target.value === "" ? null : Number(e.target.value))
        }
      />
    </label>
  );
}
const uid = () => "r" + crypto.randomUUID().slice(0, 8);
const zone = "Asia/Tehran";
function date(
  label: string,
  value: string | null,
  set: (v: string | null) => void,
) {
  return (
    <label>
      {label}
      <input
        type="datetime-local"
        value={
          value
            ? DateTime.fromISO(value, { zone }).toFormat("yyyy-MM-dd'T'HH:mm")
            : ""
        }
        onChange={(e) =>
          set(
            e.target.value
              ? DateTime.fromISO(e.target.value, { zone }).toUTC().toISO()
              : null,
          )
        }
      />
    </label>
  );
}
function select<T extends string>(
  label: string,
  options: Record<T, string>,
  value: T,
  set: (v: T) => void,
) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value as T)}>
        {Object.entries(options).map(([v, t]) => (
          <option key={v} value={v}>
            {String(t)}
          </option>
        ))}
      </select>
    </label>
  );
}
function num(label: string, v: number, set: (n: number) => void, min = 0) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        value={v}
        onChange={(e) => {
          const value = Number(e.target.value);
          if (Number.isSafeInteger(value) && value >= min) set(value);
        }}
      />
    </label>
  );
}
async function request<T>(
  query = "",
  body?: unknown,
): Promise<{ admin: boolean; preview: boolean; result: T }> {
  const res = await fetch(
    "/api/admin/campaigns" + query,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const json = await res.json();
  if (!res.ok) throw Error(json.error || "خطای ارتباط");
  return json;
}
export default function Studio() {
  const [dirty, mark] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    function confirmExit(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", confirmExit);
    return () => window.removeEventListener("beforeunload", confirmExit);
  }, [dirty]);
  const [graph, toggleGraph] = useState(false);
  const [preview, enablePreview] = useState(false);
  const [policy, setPolicy] = useState<keyof typeof policies | "">("");
  const [d, set] = useState(blank),
    [version, rev] = useState(0),
    [list, show] = useState<Summary[]>([]),
    [history, log] = useState<Revision[]>([]),
    [admin, grant] = useState(false),
    [message, say] = useState(""),
    [busy, wait] = useState(false),
    [input, scenario] = useState(emptyScenario),
    [out, result] = useState<Output[]>([]),
    [page, paginate] = useState(0);
  const [past, undo] = useState<Definition[]>([]),
    [future, redo] = useState<Definition[]>([]);
  const drafts = useEditorDrafts(admin, dirty, d, version);
  async function run(fn: () => Promise<void>) {
    wait(true);
    say("");
    try {
      await fn();
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function refresh(p: number) {
    const data = await request<Summary[]>("?page=" + p);
    show(data.result);
    grant(data.admin);
    enablePreview(data.preview);
    paginate(p);
  }
  useEffect(() => {
    void run(() => refresh(0));
  }, []);
  function update(fn: (draft: Definition) => void) {
    mark(true);
    const copy = structuredClone(d);
    fn(copy);
    undo([...past.slice(-29), d]);
    redo([]);
    set(copy);
    result([]);
  }
  function reset(data: Definition, v = 0, restoring = false) {
    if (!restoring && dirty && !confirm("تغییرات ذخیره‌نشده کنار گذاشته شود؟")) return false;
    if (!restoring) void drafts.clear();
    mark(false);
    set(data);
    rev(v);
    undo([]);
    redo([]);
    result([]);
    scenario(emptyScenario());
    log([]);
    say("");
    return true;
  }
  async function open(slug: string, v: number, head = v) {
    const item = await request<Revision>("?slug=" + slug + "&version=" + v);
    if (!item.result) throw Error("نسخه پیدا نشد");
    const rows = await request<Revision[]>("?slug=" + slug);
    if (reset(item.result.data, head)) log(rows.result);
  }
  async function restoreDraft(draft: Draft) {
    if (dirty && !confirm("تغییرات فعلی با پیش‌نویس بازیابی‌شده جایگزین شود؟")) return;
    await drafts.restore(draft);
    reset(draft.data, draft.base, true);
    mark(true);
  }
  async function write(operation: "save" | "publish" | "pause") {
    if (
      operation !== "save" &&
      !confirm(
        operation === "publish"
          ? "نسخه ذخیره‌شده برای نمایش عمومی منتشر شود؟"
          : "نمایش عمومی متوقف شود؟",
      )
    )
      return;
    const { result: r } = await request<Revision>("", {
      operation,
      data: d,
      expected: version,
    });
    mark(false);
    await drafts.clear();
    rev(r.version);
    set(r.data);
    await refresh(0);
    log((await request<Revision[]>("?slug=" + d.slug)).result);
    say("ثبت شد · نسخه " + r.version);
  }
  const rules = d.groups.flatMap((g) => g.rules);
  function editInput(fn: (s: Scenario) => void) {
    const copy = structuredClone(input);
    fn(copy);
    scenario(copy);
  }
  return (
    <main className={css.studio} dir="rtl">
      <h1>مرکز مدیریت جشنواره‌ها</h1>
      <PoetryCorpusEditor />
      <Poems />
      <PoetryClearance />
      <p>
        مبلغ‌ها به تومان و زمان‌ها به وقت تهران هستند. فعال‌سازی مالی مستقل از
        ذخیره و انتشار اطلاعیه است.
      </p>
      <div role="status">{message}</div>
      {admin && <section>
        <p role="status">{drafts.status}</p>
        {drafts.available.length > 0 && <details>
          <summary>پیش‌نویس‌های خودکار قابل بازیابی</summary>
          {drafts.available.map(draft => <div key={draft.id}>
            <span>{draft.data.title || "بدون نام"} · {new Date(draft.updated).toLocaleString("fa-IR", { timeZone: zone })}</span>
            <button onClick={() => run(() => restoreDraft(draft))}>بازیابی</button>
            <button onClick={() => run(async () => {
              if (confirm("این پیش‌نویس خودکار حذف شود؟")) await drafts.remove(draft);
            })}>حذف</button>
          </div>)}
        </details>}
      </section>}
      <fieldset disabled={busy}>
        <nav>
          <button onClick={() => reset(blank)}>جشنواره جدید</button>
          <button onClick={() => {
            if (reset(buildYaldaSaleDraft())) say("قالب قیمت‌های اعلام‌شدهٔ یلدا در پیش‌نویس باز شد؛ بازه و بودجه را تعیین کنید.");
          }}>قالب تخفیف محصولات یلدا</button>
          <button onClick={() => {
            if (reset(buildYaldaRewardDraft())) say("قالب هدایا و ارسال یلدا در پیش‌نویس باز شد؛ SKU، موجودی و بهای تأمین هدایا را تکمیل کنید.");
          }}>قالب هدایا و ارسال یلدا</button>
          <button onClick={() => {
            if (reset(buildYaldaCompleteDraft())) say("قالب کامل یلدا باز شد: قیمت، هدیه، انتخاب هدیه و ارسال در یک کمپین و بودجه.");
          }}>قالب کامل جشنواره یلدا</button>
          <button onClick={() => reset({ ...d, slug: "" })}>ساخت کپی</button>
          {list.map((x) => (
            <button
              key={x._id}
              onClick={() => run(() => open(x._id, x.version))}
            >
              {x.title} · {x.live ? "منتشرشده" : "پیش‌نویس"}
            </button>
          ))}
          {page > 0 && (
            <button onClick={() => run(() => refresh(page - 1))}>قبلی</button>
          )}
          {list.length === 20 && (
            <button onClick={() => run(() => refresh(page + 1))}>بعدی</button>
          )}
        </nav>
        <section>
          <h2>مشخصات و زمان‌بندی · نسخه {version}</h2>
          {d.slug === "yalda-sale" && <aside role="note">
            <h3>کنترل فهرست قیمت یلدا</h3>
            <p>۲۱ تنوع فعال با قیمت نهایی اعلام‌شده در قالب قرار گرفته‌اند. قیمت پایهٔ کاتالوگ ریمل تقویت‌کننده ۸۰۰٬۰۰۰ تومان است، درحالی‌که پیام یلدا قیمت قبل را ۶۹۰٬۰۰۰ اعلام کرده؛ قیمت نهایی ۶۵۹٬۰۰۰ حفظ شده و این اختلاف باید پیش از تبلیغ عمومی تأیید شود.</p>
            <p>مداد سرمه SKU فعال ندارد و به محصول دیگری وصل نشده است.</p>
            <p>روغن تخم کدو ۲۵۰ میل و دو مدل کپسول با همان قیمت عادی باقی مانده‌اند.</p>
          </aside>}
          {d.slug === "yalda-rewards" && <aside role="note">
            <h3>پیش‌نیاز هدیه‌ها</h3>
            <p>برای جایزهٔ کاتالوگی، تنوع فعال، شناسه و موجودی کالا را انتخاب کنید. برای گیفت دستی، نام، هزینهٔ تأمین و وزن را ثبت کنید؛ این گیفت از موجودی کاتالوگ کم نمی‌شود.</p>
            <p>در سازندهٔ شرط و جایزه، شرط واجدشدن را تنظیم کنید و تعداد انتخاب لازم مشتری را مشخص کنید. بودجه و بازهٔ زمانی جشنواره را هم پیش از انتشار بررسی کنید.</p>
          </aside>}
          {d.slug === "yalda-festival" && <aside role="note">
            <h3>پیش‌نیازهای اجرای کامل یلدا</h3>
            <p>برای جایزهٔ کاتالوگی، تنوع فعال، شناسه و موجودی کالا را انتخاب کنید. برای گیفت دستی، نام، هزینهٔ تأمین و وزن را ثبت کنید؛ این گیفت از موجودی کاتالوگ کم نمی‌شود.</p>
            <p>سازندهٔ شرط و جایزه امکان ترکیب شرط‌ها و تعیین تعداد انتخاب لازم مشتری را می‌دهد. بودجهٔ کل، بودجهٔ روزانه و تاریخ معتبر را پیش از انتشار بررسی کنید.</p>
            <p>بهای تأمین همهٔ هدایا باید مثبت و سقف هزینهٔ اضافهٔ ارسال جداگانه تعیین شود. بودجهٔ کل، بودجهٔ روزانه و تاریخ معتبر را ثبت کنید. اگر کالایی فروخته یا بودجه تمام شود، سبد به‌جای حذف خاموش وعده، خطای روشن نشان می‌دهد.</p>
            <p>قیمت پایهٔ فعلی کاتالوگ ریمل ۸۰۰٬۰۰۰ تومان است، اما پیام یلدا ۶۹۰٬۰۰۰ تومان را قیمت پیشین می‌داند؛ قیمت نهایی ۶۵۹٬۰۰۰ تومان در قالب هست و اختلاف باید پیش از نمایش عمومی تأیید شود. مداد سرمه به دلیل نداشتن SKU وارد نشده است.</p>
          </aside>}
          <div>
            <label>
              نام
              <input
                value={d.title}
                onChange={(e) => update((c) => (c.title = e.target.value))}
              />
            </label>
            <label>
              شناسه لاتین
              <input
                dir="ltr"
                disabled={!!version}
                value={d.slug}
                onChange={(e) => update((c) => (c.slug = e.target.value))}
              />
            </label>
            <label>
              پیام اصلی
              <input
                value={d.headline}
                onChange={(e) => update((c) => (c.headline = e.target.value))}
              />
            </label>
            {date("آغاز", d.start, (v) => update((c) => (c.start = v)))}
            {date("پایان", d.end, (v) => update((c) => (c.end = v)))}
            <label>
              <input type="checkbox" checked={d.homeBanner === true}
                onChange={event => update(c => {
                  c.homeBanner = event.target.checked;
                  if (c.homeBanner && !c.bannerLabel) c.bannerLabel = "مشاهده جشنواره";
                })} />
              نمایش بنر جشنواره در صفحه اصلی
            </label>
            {d.homeBanner && <label>عنوان پیوند بنر
              <input value={d.bannerLabel ?? ""} onChange={event =>
                update(c => { c.bannerLabel = event.target.value; })} />
            </label>}
            <label>
              <input type="checkbox" checked={d.floatingButton === true}
                onChange={event => update(c => { c.floatingButton = event.target.checked; })} />
              نمایش دکمه شناور هدیه
            </label>
            {d.slug === "yalda" && <label>
              <input type="checkbox" checked={d.requireFortune === true}
                onChange={event => update(c => { c.requireFortune = event.target.checked; })} />
              دسترسی به مزایای جشنواره پس از دریافت فال و ورود
              <small>قیمت و هدایا همچنان از قوانین جشنواره و سبد محاسبه می‌شوند. قیمت عمومی مجاز نیست.</small>
            </label>}
            {d.slug === "yalda" && <label>
              سقف فال برای هر بازدیدکننده
              <input type="number" min={1} max={1000} step={1} value={d.maxReadings ?? ''}
                placeholder="بدون محدودیت" onChange={event => update(c => {
                  if (event.target.value === '') delete c.maxReadings;
                  else c.maxReadings = Number(event.target.value);
                })} />
            </label>}
          </div>
          {d.slug === "yalda" && <AppearanceEditor value={d.appearance} onChange={value => update(c => { c.appearance = value; })} />}
          <LandingInformationEditor value={d.information} onChange={value => update(c => { c.information = value; })} />
          {preview && version > 0 && (
            <p>
              <a href={`/events/${encodeURIComponent(d.slug)}?version=${version}`} target="_blank" rel="noreferrer">
                پیش‌نمایش خصوصی نسخه ذخیره‌شده رویداد
              </a>
            </p>
          )}
          <TargetingEditor value={d.targeting} onChange={value => update(c => { c.targeting = value; })} />
          {d.slug === "yalda" && <details>
            <summary>محصولات برگزیده یلدا · {d.featuredSkus?.length ?? 0}</summary>
            <p>تا ۱۲ تنوع را به ترتیب نمایش انتخاب کنید. کالاهای ناموجود نمایش داده نمی‌شوند.</p>
            <VariantPicker add={(name, sku) => {
              if (d.featuredSkus?.includes(sku) || (d.featuredSkus?.length ?? 0) >= 12) {
                say("تنوع تکراری است یا سقف ۱۲ مورد پر شده است.");
                return;
              }
              update(c => { c.featuredSkus = [...(c.featuredSkus ?? []), sku]; });
              say(name + " به مجموعه اضافه شد.");
            }} />
            {(d.featuredSkus ?? []).map((sku, index) => <div key={sku}>
              <span>{sku}</span>{" "}
              <button disabled={index === 0} onClick={() => update(c => {
                const list = c.featuredSkus!;
                [list[index - 1], list[index]] = [list[index], list[index - 1]];
              })}>جابه‌جایی به بالا</button>{" "}
              <button onClick={() => update(c => { c.featuredSkus = c.featuredSkus?.filter(item => item !== sku); })}>حذف</button>
            </div>)}
          </details>}
          {d.slug === "yalda" && <details>
            <summary>متن‌های فال حافظ</summary>
            {d.copy ? (
              <>
                <div>
                  {(Object.keys(copyLabels) as (keyof typeof copyLabels)[]).map(
                    (k) => (
                      <label key={k}>
                        {copyLabels[k]}
                        <input
                          value={d.copy![k]}
                          onChange={(e) =>
                            update((c) => (c.copy![k] = e.target.value))
                          }
                        />
                      </label>
                    ),
                  )}
                </div>
                <label>
                  <input type="checkbox" checked={Boolean(d.copy.gift)}
                    onChange={event => update(c => {
                      if (event.target.checked) c.copy!.gift = structuredClone(yalda.copy!.gift!);
                      else delete c.copy!.gift;
                    })} />
                  نمایش گردش بازکردن هدیه
                </label>
                {d.copy.gift && (Object.keys(giftLabels) as (keyof typeof giftLabels)[]).map(key => (
                  <label key={key}>{giftLabels[key]}
                    <input value={d.copy!.gift![key]} onChange={event =>
                      update(c => { c.copy!.gift![key] = event.target.value; })} />
                  </label>
                ))}
                <button onClick={() => update((c) => delete c.copy)}>
                  حذف متن‌های فال
                </button>
                {preview && version > 0 && (
                  <a
                    href={
                      "/yalda?campaign=" +
                      encodeURIComponent(d.slug) +
                      "&version=" +
                      version
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    پیش‌نمایش نسخه ذخیره‌شده در محیط آزمایشی
                  </a>
                )}
              </>
            ) : (
              <button
                onClick={() =>
                  update(
                    (c) =>
                      (c.copy = {
                        intro: "",
                        wish: "",
                        read: "",
                        again: "",
                        reflection: "",
                        closing: "",
                      }),
                  )
                }
              >
                افزودن متن‌های فال
              </button>
            )}
          </details>}
          <details>
            <summary>قیمت محصولات و ارسال · {d.prices.length} کالا</summary>
            <p>
              مبلغ خالی یعنی تعیین نشده است. صفر یعنی رایگان. قیمت‌ها پس از
              فعال‌سازی مالی روی سبد واجد شرایط اعمال می‌شوند. برای کالای وزنی، مبلغ بر اساس واحد قیمت محصول است.
            </p>
            {optionalAmount("نرخ ارسال", d.freight, (v) =>
              update((c) => (c.freight = v)),
            )}
            <VariantPicker allowMeasured
              add={(name, sku) => {
                if (d.prices.some((l) => l.sku === sku)) {
                  say("این تنوع قبلاً اضافه شده است");
                  return;
                }
                update((c) =>
                  c.prices.push({ id: uid(), name, sku, price: null }),
                );
              }}
            />
            {d.prices.map((line, i) => (
              <div key={line.id}>
                <label>
                  نام کالا
                  <input
                    value={line.name}
                    onChange={(e) =>
                      update((c) => (c.prices[i].name = e.target.value))
                    }
                  />
                </label>
                <label>
                  شناسه کالا یا تنوع
                  <input
                    value={line.sku}
                    onChange={(e) =>
                      update((c) => (c.prices[i].sku = e.target.value))
                    }
                  />
                </label>
                {optionalAmount("قیمت واحد", line.price, (v) =>
                  update((c) => (c.prices[i].price = v)),
                )}
                <button
                  onClick={() => {
                    update((c) => c.prices.splice(i, 1));
                    editInput((s) => delete s.quantities[line.id]);
                  }}
                >
                  حذف کالا
                </button>
              </div>
            ))}
            <button
              onClick={() =>
                update((c) =>
                  c.prices.push({ id: uid(), name: "", sku: "", price: null }),
                )
              }
            >
              افزودن کالا
            </button>
          </details>
          {(!d.start || !d.end) && <p>بازه اجرا تعیین نشده است.</p>}
          <nav>
            <button
              disabled={!past.length}
              onClick={() => {
                redo([...future, d]);
                mark(true);
                set(past.at(-1)!);
                undo(past.slice(0, -1));
                result([]);
              }}
            >
              واگرد
            </button>
            <button
              disabled={!future.length}
              onClick={() => {
                undo([...past, d]);
                mark(true);
                set(future.at(-1)!);
                redo(future.slice(0, -1));
                result([]);
              }}
            >
              بازانجام
            </button>
            <button onClick={() => run(() => write("save"))}>
              ذخیره پیش‌نویس
            </button>
            {admin && version > 0 && (
              <>
                <button onClick={() => run(() => write("publish"))}>
                  انتشار اطلاع‌رسانی
                </button>
                {history[0]?.live && (
                  <button onClick={() => run(() => write("pause"))}>
                    توقف نمایش
                  </button>
                )}
              </>
            )}
          </nav>
          <details>
            <summary>تاریخچه تغییرات · ۲۰ نسخه اخیر</summary>
            {!!history.length && <RevisionReview key={d.slug} draft={d}
              versions={history.map(row => row.version)}
              restore={data => {
                if (data.slug !== d.slug) return;
                undo([...past.slice(-29), d]);
                redo([]);
                set(structuredClone(data));
                mark(true);
                result([]);
                say("نسخه به پیش‌نویس بازگردانده شد. برای ثبت، ذخیره کنید.");
              }} />}
            {history.map((row) => (
              <button
                key={row.version}
                onClick={() => run(() => open(d.slug, row.version, version))}
              >
                {row.version} ·{" "}
                {
                  { save: "ذخیره", publish: "انتشار", pause: "توقف" }[
                    row.operation
                  ]
                }{" "}
                ·{" "}
                {new Date(row.created).toLocaleString("fa-IR", {
                  timeZone: zone,
                })}{" "}
                · {row.actor}
              </button>
            ))}
          </details>
        </section>
        {admin && version > 0 && !dirty && (
          <Operations key={d.slug + version} slug={d.slug} version={version} targeted={hasTargeting(d.targeting)} hasGifts={rules.some((rule) => rule.action === "gift")} />
        )}
        <h2>هدایای انتخابی بر اساس خرید</h2>
        <GiftSelectionBuilder
          groups={d.groups}
          disabled={d.groups.length >= 24}
          maxOptions={Math.max(0, 64 - rules.length)}
          onAdd={(group) => {
            const appendGroup = () => update((c) => {
              const previousLastGroup = c.groups.at(-1)?.id;
              c.groups.push(group);
              if (previousLastGroup && c.transitions?.length) {
                c.transitions = c.transitions.map((edge) => edge.from === previousLastGroup && edge.to === null
                  ? { ...edge, to: group.id } : edge);
              }
            });
            if (!group.id.startsWith("gift-tier-")) {
              appendGroup();
              return undefined;
            }
            const firstCondition = group.rules[0]?.conditions[0];
            if (!firstCondition) return "شرط جایزه معتبر نیست.";
            const tierPrefix = `gift-tier-${firstCondition.field}-`;
            const existingTiers = d.groups.filter((candidate) => candidate.id.startsWith(tierPrefix));
            const floorOf = (candidate: typeof group) => candidate.rules[0]?.conditions.find((condition) =>
              condition.field === firstCondition.field && condition.op === "gte" &&
              condition.math === "identity" && condition.operand === 0)?.value;
            const previousTiers = existingTiers.map((candidate) => ({
              candidate,
              floor: floorOf(candidate),
            }));
            if (previousTiers.some((tier) => tier.floor === undefined))
              return "یکی از سطح‌های قبلی در تنظیمات کامل تغییر کرده است؛ پیش از افزودن سطح تازه آن را بررسی کنید.";
            const highest = previousTiers.sort((a, b) => (b.floor ?? 0) - (a.floor ?? 0))[0];
            if (highest?.floor !== undefined && firstCondition.value <= highest.floor)
              return "برای معیار یکسان، حد خرید سطح جدید باید از سطح قبلی بیشتر باشد.";
            if (highest && !highest.candidate.rules.every((rule) => rule.action === "gift" &&
              rule.conditions.length >= 1 && rule.conditions.length <= 2 &&
              rule.conditions.filter((condition) => condition.op === "gte").length === 1 &&
              rule.conditions.filter((condition) => condition.op === "lt").length <= 1 &&
              rule.conditions.some((condition) => condition.op === "gte" && condition.value === highest.floor) &&
              rule.conditions.every((condition) =>
                condition.field === firstCondition.field && condition.math === "identity" &&
                condition.operand === 0 && (condition.op === "gte" || condition.op === "lt"))))
              return "سطح قبلی شرط پیشرفته دارد؛ برای جلوگیری از تغییر ناخواسته، آن را در تنظیمات کامل ویرایش کنید.";

            update((c) => {
            if (highest) {
              const prior = c.groups.find((candidate) => candidate.id === highest.candidate.id);
              prior?.rules.forEach((rule) => {
                const upper = rule.conditions.find((condition) =>
                  condition.field === firstCondition.field && condition.op === "lt");
                if (upper) upper.value = firstCondition.value;
                else rule.conditions.push({ ...firstCondition, op: "lt" });
              });
            }
            const previousLastGroup = c.groups.at(-1)?.id;
            c.groups.push(group);
            if (previousLastGroup && c.transitions?.length)
              c.transitions = c.transitions.map((edge) => edge.from === previousLastGroup && edge.to === null
                ? { ...edge, to: group.id } : edge);
            });
            return undefined;
          }}
        />
        <details className={css.advancedRules}>
          <summary>تنظیمات کامل قوانین و گردش کار · {d.groups.length.toLocaleString("fa-IR")} گروه</summary>
          <button aria-expanded={graph} onClick={() => toggleGraph(!graph)}>
            {graph ? "بستن نقشه" : "نمایش نقشه"}
          </button>
          {graph && <Workflow data={d} edit={update} />}
          {!graph && <WorkflowTransitionsEditor data={d} edit={update} />}
          <p>
            ترتیب از بالا به پایین است. هر وابستگی یا جایگزینی باید به گروه قبلی
            اشاره کند.
          </p>
          <nav>
            {d.groups.map((g, i) => (
              <a key={g.id} href={"#" + g.id}>
                {i + 1} · {g.title} ← {policies[g.policy]}
              </a>
            ))}
          </nav>
        {d.groups.map((g, i) => {
          const change = (fn: (group: typeof g) => void) =>
            update((c) => fn(c.groups[i]));
          return (
            <section key={g.id} id={g.id}>
              <div>
                <label>
                  نام گروه
                  <input
                    value={g.title}
                    onChange={(e) => change((x) => (x.title = e.target.value))}
                  />
                </label>
                {select("سیاست انتخاب", policies, g.policy, (v) =>
                  change((x) => {
                    x.policy = v;
                    if (v !== "choice") delete x.minSelections;
                  }),
                )}
                {["choice", "minimum", "maximum", "exact"].includes(g.policy) &&
                  num("تعداد", g.limit, (v) => change((x) => {
                    x.limit = v;
                    if (x.minSelections !== undefined && x.minSelections > v) x.minSelections = v;
                  }))}
                {g.policy === "choice" && <>
                  {num("حداقل انتخاب لازم", g.minSelections ?? 0, (v) => change((x) => {
                    if (v <= 0) delete x.minSelections;
                    else x.minSelections = v;
                  }))}
                  <small>صفر یعنی انتخاب اختیاری؛ برای جایزهٔ اجباری حداقل را مشخص کنید.</small>
                </>}
                <label>
                  <input
                    type="checkbox"
                    checked={g.lock}
                    onChange={(e) => change((x) => (x.lock = e.target.checked))}
                  />
                  قفل انتخاب پس از ثبت سفارش تا آزادسازی رزرو یا پایان نسخه
                </label>
                {i > 0 && (
                  <button
                    onClick={() =>
                      update((c) =>
                        c.groups.splice(i - 1, 0, ...c.groups.splice(i, 1)),
                      )
                    }
                  >
                    انتقال به بالا
                  </button>
                )}
                <button onClick={() => update((c) => c.groups.splice(i, 1))}>
                  حذف گروه
                </button>
              </div>
              {g.rules.map((r, j) => {
                const edit = (fn: (rule: typeof r) => void) =>
                  change((x) => fn(x.rules[j]));
                return (
                  <article key={r.id}>
                    <div>
                      <label>
                        عنوان یا پیام
                        <input
                          value={r.title}
                          onChange={(e) =>
                            edit((x) => (x.title = e.target.value))
                          }
                        />
                      </label>
                      <label>
                        شرح هدیه یا عملیات
                        <input
                          value={r.description}
                          onChange={(e) =>
                            edit((x) => (x.description = e.target.value))
                          }
                        />
                      </label>
                      {select("عملیات", actions, r.action, (v) =>
                        edit((x) => (x.action = v)),
                      )}
                      {["fixed", "shipping", "percent"].includes(r.action) &&
                        num(
                          r.action === "percent" ? "درصد" : "مبلغ",
                          r.amount,
                          (v) => edit((x) => (x.amount = v)),
                        )}
                      {r.action === "percent" && (
                        <>
                          {select("مبنای محاسبه", fields, r.base, (v) =>
                            edit((x) => (x.base = v)),
                          )}
                          {num("سقف", r.cap, (v) => edit((x) => (x.cap = v)))}
                        </>
                      )}
                      {r.action === "gift" && (
                        <>
                          {select("نوع جایزه", { catalog: "کالای فروشگاه", custom: "گیفت دستی" }, r.giftSource ?? "catalog", (value) =>
                            edit((x) => {
                              if (value === "custom") {
                                x.giftSource = "custom";
                                x.sku = x.sku.startsWith("MANUAL-GIFT-") ? x.sku : `MANUAL-GIFT-${crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()}`;
                                x.giftWeightGrams ??= 200;
                              } else {
                                delete x.giftSource;
                                delete x.giftWeightGrams;
                                if (x.sku.startsWith("MANUAL-GIFT-")) x.sku = "";
                              }
                            }))}
                          {r.giftSource === "custom" ? <>
                            <small>عنوان بالای این قانون، نام گیفتی است که در سفارش مشتری نمایش داده می‌شود.</small>
                            <label>وزن تقریبی هر گیفت (گرم)<input type="number" min="1" max="50000" value={r.giftWeightGrams ?? 200}
                              onChange={(event) => edit((x) => { x.giftWeightGrams = Number(event.target.value); })} /></label>
                            <label>شناسهٔ داخلی گیفت<input value={r.sku} readOnly /></label>
                          </> : <>
                            <VariantPicker add={(_, sku) => edit((x) => { x.sku = sku; })} />
                            <label>شناسهٔ تنوع هدیه<input value={r.sku} onChange={(e) => edit((x) => (x.sku = e.target.value))} /></label>
                          </>}
                          <small>
                            {r.giftSource === "custom"
                              ? "گیفت دستی از کاتالوگ کالا کم نمی‌شود؛ هزینهٔ تأمین و وزن آن برای بودجه و ارسال ثبت می‌شود."
                              : "هر انتخاب یک واحد از موجودی واقعی کالا کسر می‌کند."} هزینهٔ اضافهٔ حمل از بودجه کسر می‌شود.
                          </small>
                        </>
                      )}
                      {num(
                        r.action === "gift"
                          ? "بهای تأمین هدیه (تومان)"
                          : "هزینه اضافه",
                        r.cost,
                        (v) => edit((x) => (x.cost = v)),
                        r.action === "gift" && r.giftSource === "custom" ? 1 : 0,
                      )}
                      {num("سطح", r.tier, (v) => edit((x) => (x.tier = v)))}
                      {num("اولویت", r.priority, (v) =>
                        edit((x) => (x.priority = v)),
                      )}
                      {num("وزن", r.weight, (v) => edit((x) => (x.weight = v)))}
                    </div>
                    <div>
                      {select("ترکیب شرط‌ها", joins, r.join, (v) =>
                        edit((x) => (x.join = v)),
                      )}
                      {["min", "max", "exact"].includes(r.join) &&
                        num("تعداد شرط", r.count, (v) =>
                          edit((x) => (x.count = v)),
                        )}
                    </div>
                    {r.branches.map((b, k) => (
                      <div key={b.id}>
                        <label>
                          نام زیرگروه
                          <input
                            value={b.title}
                            onChange={(e) =>
                              edit(
                                (x) => (x.branches[k].title = e.target.value),
                              )
                            }
                          />
                        </label>
                        {select(
                          "گروه بالادست",
                          {
                            "": "ریشه",
                            ...Object.fromEntries(
                              r.branches
                                .slice(0, k)
                                .map((t) => [t.id, t.title]),
                            ),
                          },
                          b.parent ?? "",
                          (v) =>
                            edit(
                              (x) => (x.branches[k].parent = v || undefined),
                            ),
                        )}
                        {select("ترکیب زیرگروه", joins, b.join, (v) =>
                          edit((x) => (x.branches[k].join = v)),
                        )}
                        {["min", "max", "exact"].includes(b.join) &&
                          num("تعداد شرط", b.count, (v) =>
                            edit((x) => (x.branches[k].count = v)),
                          )}
                        <button
                          onClick={() =>
                            edit((x) => {
                              x.branches.splice(k, 1);
                              [...x.branches, ...x.conditions].forEach((t) => {
                                if (t.parent === b.id) t.parent = b.parent;
                              });
                            })
                          }
                        >
                          حذف زیرگروه
                        </button>
                      </div>
                    ))}
                    {r.branches.length < 8 && (
                      <button
                        onClick={() =>
                          edit((x) =>
                            x.branches.push({
                              id: uid(),
                              title: "زیرگروه " + (x.branches.length + 1),
                              join: "all",
                              count: 0,
                            }),
                          )
                        }
                      >
                        افزودن زیرگروه شرط
                      </button>
                    )}
                    {r.conditions.map((a, k) => (
                      <div key={k}>
                        {r.branches.length > 0 &&
                          select(
                            "گروه شرط",
                            {
                              "": "ریشه",
                              ...Object.fromEntries(
                                r.branches.map((t) => [t.id, t.title]),
                              ),
                            },
                            a.parent ?? "",
                            (v) =>
                              edit(
                                (x) =>
                                  (x.conditions[k].parent = v || undefined),
                              ),
                          )}
                        <FormulaEditor value={a.formula} field={a.field}
                          change={v => edit(x => { x.conditions[k].formula = v; })} />
                        {!a.formula && <>
                        {select("متغیر", fields, a.field, (v) =>
                          edit((x) => (x.conditions[k].field = v)),
                        )}
                        {select("فرمول", math, a.math, (v) =>
                          edit((x) => (x.conditions[k].math = v)),
                        )}
                        {a.math !== "identity" &&
                          num("عملوند", a.operand, (v) =>
                            edit((x) => (x.conditions[k].operand = v)),
                          )}
                        </>}
                        {select("مقایسه", operators, a.op, (v) =>
                          edit((x) => (x.conditions[k].op = v)),
                        )}
                        {num("مقدار", a.value, (v) =>
                          edit((x) => (x.conditions[k].value = v)),
                        )}
                        <button
                          onClick={() => edit((x) => x.conditions.splice(k, 1))}
                        >
                          حذف شرط
                        </button>
                      </div>
                    ))}
                    <button
                      onClick={() =>
                        edit((x) =>
                          x.conditions.push({
                            field: "subtotal",
                            math: "identity",
                            operand: 0,
                            op: "gte",
                            value: 0,
                          }),
                        )
                      }
                    >
                      افزودن شرط
                    </button>
                    <button
                      onClick={() =>
                        change((x) =>
                          x.rules.push({ ...structuredClone(r), id: uid() }),
                        )
                      }
                    >
                      تکثیر قانون
                    </button>
                    <button onClick={() => change((x) => x.rules.splice(j, 1))}>
                      حذف قانون
                    </button>
                    {j > 0 && (
                      <button
                        onClick={() =>
                          change((x) =>
                            x.rules.splice(j - 1, 0, ...x.rules.splice(j, 1)),
                          )
                        }
                      >
                        بالا
                      </button>
                    )}
                    {rules.length > 1 && (
                      <details>
                        <summary>روابط و محرومیت‌ها</summary>
                        {(["requires", "excludes", "replaces"] as const).map(
                          (key) => (
                            <div key={key}>
                              {
                                {
                                  requires: "نیازمند",
                                  excludes: "ناسازگار با",
                                  replaces: "جایگزین",
                                }[key]
                              }
                              {(key === "excludes"
                                ? rules
                                : d.groups.slice(0, i).flatMap((x) => x.rules)
                              )
                                .filter((x) => x.id !== r.id)
                                .map((t) => (
                                  <label key={t.id}>
                                    <input
                                      type="checkbox"
                                      checked={r[key].includes(t.id)}
                                      onChange={(e) =>
                                        edit(
                                          (x) =>
                                            (x[key] = e.target.checked
                                              ? [...x[key], t.id]
                                              : x[key].filter(
                                                  (id) => id !== t.id,
                                                )),
                                        )
                                      }
                                    />
                                    {t.title}
                                  </label>
                                ))}
                            </div>
                          ),
                        )}
                      </details>
                    )}
                  </article>
                );
              })}
              <button
                onClick={() => change((x) => x.rules.push(newRule(uid())))}
              >
                افزودن قانون
              </button>
            </section>
          );
        })}
        <label>
          روش انتخاب گروه جدید
          <select
            value={policy}
            onChange={(e) =>
              setPolicy(e.target.value as keyof typeof policies | "")
            }
          >
            <option value="">انتخاب کنید</option>
            {Object.entries(policies).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={!policy}
          onClick={() =>
            policy &&
            update((c) =>
              c.groups.push({
                id: uid(),
                title: "گروه جدید",
                policy,
                limit: 1,
                lock: false,
                rules: [],
              }),
            )
          }
        >
          افزودن گروه
        </button>
        </details>
        <section>
          <h2>شبیه‌ساز</h2>
          {d.targeting && <fieldset>
            <legend>داده آزمایشی شرط مشتری و سبد</legend>
            <label><input type="checkbox" checked={input.target?.guest ?? true} onChange={e =>
              editInput(s => { s.target = { lines: [], ...s.target, guest: e.target.checked }; })} />
              مهمان
            </label>
            <label>شناسه مشتری آزمایشی
              <input value={input.target?.account ?? ""} onChange={e => editInput(s => {
                s.target = { guest: false, lines: [], ...s.target, account: e.target.value };
              })} />
            </label>
            <label>گروه آزمایشی
              <select value={input.target?.cohort ?? ""} onChange={e => editInput(s => {
                s.target = { guest: false, lines: [], ...s.target, cohort: (e.target.value || undefined) as "new" | "returning" | undefined };
              })}>
                <option value="">تعیین نشده</option><option value="new">جدید</option><option value="returning">بازگشتی</option>
              </select>
            </label>
            <label>شناسه تنوع در سبد آزمایشی
              <input value={input.target?.lines[0]?.sku ?? ""} onChange={e => editInput(s => {
                const line = s.target?.lines[0] ?? { sku: "", categoryIds: [] };
                s.target = { guest: false, ...s.target, lines: [{ ...line, sku: e.target.value }] };
              })} />
            </label>
            <label>شناسه دسته در سبد آزمایشی
              <input value={input.target?.lines[0]?.categoryIds[0] ?? ""} onChange={e => editInput(s => {
                const line = s.target?.lines[0] ?? { sku: "", categoryIds: [] };
                s.target = { guest: false, ...s.target, lines: [{ ...line, categoryIds: e.target.value ? [e.target.value] : [] }] };
              })} />
            </label>
          </fieldset>}
          <div>
            {date("زمان ارزیابی", input.at, (v) => {
              if (v) editInput((s) => (s.at = v));
            })}
            {d.prices.length > 0 && (
              <p>
                فقط مبلغ و تعداد سایر اقلام را در ورودی‌های سبد وارد کنید.
                کالاهای زیر جداگانه اضافه می‌شوند.
              </p>
            )}
            {d.prices.map((line) => (
              <span key={line.id}>
                {num(
                  "تعداد " + line.name,
                  input.quantities[line.id] ?? 0,
                  (v) => editInput((s) => (s.quantities[line.id] = v)),
                )}
              </span>
            ))}
            {Object.entries(fields).map(([k, t]) => {
              const key = k as keyof typeof fields;
              return (
                <span key={k}>
                  {num(t, input.values[key], (v) =>
                    editInput((s) => (s.values[key] = v)),
                  )}
                </span>
              );
            })}
            {num("عدد قرعه از صفر تا ۹۹۹۹۹۹", input.draw, (v) =>
              editInput((s) => (s.draw = v)),
            )}
          </div>
          {rules.map((r) => (
            <div key={r.id}>
              <strong>{r.title}</strong>
              {(["selected", "confirmed"] as const).map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={input[k].includes(r.id)}
                    onChange={(e) =>
                      editInput(
                        (s) =>
                          (s[k] = e.target.checked
                            ? [...s[k], r.id]
                            : s[k].filter((id) => id !== r.id)),
                      )
                    }
                  />
                  {k === "selected" ? "انتخاب" : "تأیید قبلی"}
                </label>
              ))}
              {r.action === "gift" &&
                rules.find((t) => t.action === "gift" && t.sku === r.sku) ===
                  r &&
                num("موجودی مشترک " + r.sku, input.stock[r.id] ?? 0, (v) =>
                  editInput((s) => (s.stock[r.id] = v)),
                )}
            </div>
          ))}
          <button
            onClick={() =>
              run(async () => {
                const response = await request<Output>("", {
                  operation: "simulate",
                  input,
                  data: d,
                });
                result([response.result, ...out.slice(0, 1)]);
              })
            }
          >
            اجرای شبیه‌سازی
          </button>
          <button
            onClick={() => {
              const title = prompt("نام سناریو");
              if (title) update((c) => c.scenarios.push({ title, input }));
            }}
          >
            افزودن سناریو به پیش‌نویس
          </button>
          {d.scenarios.map((x, i) => (
            <span key={i}>
              <button onClick={() => scenario(x.input)}>{x.title}</button>
              <button onClick={() => update((c) => c.scenarios.splice(i, 1))}>
                حذف سناریو
              </button>
            </span>
          ))}
          <div>
            {out.map((o, i) => (
              <article key={i}>
                <h3>
                  {i ? "اجرای قبلی" : "آخرین اجرا"} ·{" "}
                  {o.active ? "فعال" : "خارج از زمان"}
                </h3>
                <p>
                  جمع سبد {o.values.subtotal} · تعداد {o.values.quantity} ·
                  ارسال پیش از تخفیف {o.values.shipping}
                </p>
                {o.trace.map((t) => (
                  <p key={t.id}>
                    {rules.find((r) => r.id === t.id)?.title} · {t.reason}{" "}
                    {t.checks
                      .map((c) => (c.result === null ? "محاسبه نامعتبر" : c.result) + (c.pass ? " ✓" : " ×"))
                      .join("، ")}
                  </p>
                ))}
                {o.effects.map((x) => (
                  <p key={x.id}>
                    {x.title} · {actions[x.action]}{" "}
                    {x.amount.toLocaleString("fa")}
                  </p>
                ))}
                <strong>پرداختی {o.payable.toLocaleString("fa")} تومان</strong>
                <p>
                  ارسال {o.shipping} · هزینه {o.cost} · مانده بودجه{" "}
                  {o.remaining}
                </p>
              </article>
            ))}
          </div>
        </section>
      </fieldset>
    </main>
  );
}
