"use client";

import { useState } from "react";
import { type Definition } from "@/campaigns/definition";
import { newRule } from "@/campaigns/templates";
import VariantPicker from "./VariantPicker";
import css from "./studio.module.css";

type Group = Definition["groups"][number];
type GiftOption = { title: string; sku: string; cost: string };
type PurchaseField = "subtotal" | "quantity";

function makeId(prefix: "g" | "r") {
  return prefix + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
}

export default function GiftSelectionBuilder({
  groups,
  onAdd,
  disabled = false,
  maxOptions = 64,
}: {
  groups: Group[];
  onAdd: (group: Group) => string | undefined;
  disabled?: boolean;
  maxOptions?: number;
}) {
  const [field, setField] = useState<PurchaseField>("subtotal");
  const [threshold, setThreshold] = useState("");
  const [selectionCount, setSelectionCount] = useState("1");
  const [options, setOptions] = useState<GiftOption[]>([]);
  const [message, setMessage] = useState("");

  const amount = Number(threshold);
  const count = Number(selectionCount);
  const costsAreValid = options.every((option) => {
    const cost = Number(option.cost);
    return option.cost.trim() !== "" && Number.isSafeInteger(cost) && cost > 0;
  });
  const canAdd = !disabled && Number.isSafeInteger(amount) && amount > 0 &&
    Number.isSafeInteger(count) && count > 0 && count <= options.length &&
    options.length <= maxOptions && costsAreValid;
  const choiceGroups = groups.filter((group) => group.policy === "choice");

  function addOption(title: string, sku: string) {
    setOptions((current) => {
      if (current.length >= maxOptions) {
        setMessage("ظرفیت گزینه‌های هدیهٔ این جشنواره تکمیل شده است.");
        return current;
      }
      if (current.some((option) => option.sku === sku)) {
        setMessage("این تنوع هدیه قبلاً به گزینه‌ها اضافه شده است.");
        return current;
      }
      setMessage("");
      return [...current, { title, sku, cost: "" }];
    });
  }

  function addGroup() {
    if (!canAdd) return;
    const thresholdLabel = field === "subtotal"
      ? `${amount.toLocaleString("fa-IR")} تومان`
      : `${amount.toLocaleString("fa-IR")} کالا`;
    const condition = {
      field,
      math: "identity" as const,
      operand: 0,
      op: "gte" as const,
      value: amount,
    };
    const group: Group = {
      id: `gift-tier-${field}-${makeId("g")}`,
      title: `هدیهٔ انتخابی برای خرید حداقل ${thresholdLabel}`,
      policy: "choice",
      limit: count,
      minSelections: count,
      lock: true,
      rules: options.map((option) => ({
        ...newRule(makeId("r")),
        title: option.title,
        description: `برای خرید حداقل ${thresholdLabel}`,
        action: "gift",
        sku: option.sku,
        cost: Number(option.cost),
        conditions: [{ ...condition }],
      })),
    };
    const error = onAdd(group);
    if (error) {
      setMessage(error);
      return;
    }
    setThreshold("");
    setSelectionCount("1");
    setOptions([]);
    setMessage("شرط هدیه به پیش‌نویس افزوده شد؛ برای اعمال آن، جشنواره را ذخیره و منتشر کنید.");
  }

  return (
    <section className={css.giftBuilder} aria-labelledby="gift-builder-title">
      <h3 id="gift-builder-title">ساخت شرط هدیهٔ انتخابی</h3>
      <p>
        مشخص کنید مشتری با رسیدن به چه خریدی واجد هدیه شود، چند هدیه انتخاب کند و از کدام گزینه‌ها.
      </p>
      <fieldset disabled={disabled || maxOptions <= 0} className={css.giftBuilderControls}>
      <div className={css.giftBuilderFields}>
        <label>
          شرط خرید
          <select value={field} onChange={(event) => setField(event.target.value as PurchaseField)}>
            <option value="subtotal">جمع مبلغ کالاهای سبد</option>
            <option value="quantity">تعداد کالاهای سبد</option>
          </select>
        </label>
        <label>
          {field === "subtotal" ? "حداقل مبلغ خرید (تومان)" : "حداقل تعداد کالا"}
          <input
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={threshold}
            onChange={(event) => setThreshold(event.target.value)}
            placeholder={field === "subtotal" ? "مثلاً ۴۰۰۰۰۰۰" : "مثلاً ۳"}
          />
        </label>
        <label>
          مشتری چند هدیه انتخاب کند؟
          <input
            type="number"
            min="1"
            max={Math.max(1, options.length)}
            step="1"
            inputMode="numeric"
            value={selectionCount}
            onChange={(event) => setSelectionCount(event.target.value)}
          />
        </label>
      </div>
      <small className={css.giftBuilderHint}>
        تعداد هدیه، تعداد دقیق انتخاب مشتری است. مبلغ پس از تخفیف کالا و کد تخفیف، پیش از هزینهٔ ارسال سنجیده می‌شود. سطح‌های بعدی با همان معیار، سطح قبلی را جایگزین می‌کنند.
      </small>

      <h4>گزینه‌های هدیه</h4>
      <VariantPicker add={addOption} />
      {options.length > 0 && (
        <div className={css.giftBuilderOptions}>
          {options.map((option, index) => (
            <article key={option.sku} className={css.giftBuilderOption}>
              <strong>{option.title}</strong>
              <small><bdi>{option.sku}</bdi></small>
              <label>
                بهای تأمین هر هدیه (تومان)
                <input
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={option.cost}
                  onChange={(event) => setOptions((current) => current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, cost: event.target.value } : item))}
                />
              </label>
              <button type="button" onClick={() => setOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
                حذف گزینه
              </button>
            </article>
          ))}
        </div>
      )}

      {!options.length && <p className={css.giftBuilderHint}>برای هر گزینه، تنوع هدیه را جست‌وجو و انتخاب کنید.</p>}
      {options.length > 0 && count > options.length && <p role="alert">به تعداد انتخاب مشتری، گزینهٔ هدیه اضافه کنید.</p>}
      {options.some((option) => !option.cost || Number(option.cost) <= 0) &&
        <p role="alert">بهای تأمین همهٔ هدیه‌ها را وارد کنید تا بودجه درست محاسبه شود.</p>}
      {maxOptions < 64 && <p role="note">در این جشنواره حداکثر {maxOptions.toLocaleString("fa-IR")} گزینهٔ هدیهٔ دیگر قابل افزودن است.</p>}
      <button type="button" disabled={!canAdd} onClick={addGroup}>
        افزودن شرط هدیه به جشنواره
      </button>
      </fieldset>
      {choiceGroups.length > 0 && <div className={css.giftBuilderCurrent}>
        <h4>سطح‌های هدیهٔ موجود</h4>
        {choiceGroups.map((group) => {
          const condition = group.rules[0]?.conditions.find((item) => item.field === "subtotal" || item.field === "quantity");
          const conditionText = condition
            ? `${condition.field === "subtotal" ? "جمع سبد" : "تعداد کالا"} ${condition.op === "gte" ? "حداقل" : condition.op === "gt" ? "بیشتر از" : condition.op === "lte" ? "حداکثر" : condition.op === "lt" ? "کمتر از" : "برابر"} ${condition.value.toLocaleString("fa-IR")}${condition.field === "subtotal" ? " تومان" : ""}`
            : "شرط خرید در تنظیمات کامل تعریف شده است";
          return <article key={group.id} className={css.giftBuilderOption}>
            <strong>{group.title}</strong>
            <span>{conditionText}</span>
            <small>{(group.minSelections ?? 0).toLocaleString("fa-IR")} انتخاب لازم · حداکثر {group.limit.toLocaleString("fa-IR")} گزینه از {group.rules.length.toLocaleString("fa-IR")}</small>
          </article>;
        })}
      </div>}
      {message && <p role="status">{message}</p>}
      {disabled && <p role="status">حداکثر تعداد گروه‌های این جشنواره تکمیل شده است.</p>}
    </section>
  );
}
