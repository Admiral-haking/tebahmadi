"use client";

import { useState } from "react";
import { fields, math, operators, type Definition } from "@/campaigns/definition";
import { newRule } from "@/campaigns/templates";
import VariantPicker from "./VariantPicker";
import css from "./studio.module.css";

type Group = Definition["groups"][number];
type Rule = Group["rules"][number];
type Condition = Rule["conditions"][number];
type GiftOption = { source: "catalog" | "custom"; title: string; sku: string; cost: string; weightGrams?: number };
type ConditionDraft = Omit<Condition, "value" | "operand"> & { value: string; operand: string };

function makeId(prefix: "g" | "r") {
  return prefix + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
}

function newCondition(): ConditionDraft {
  return { field: "subtotal", math: "identity", operand: "0", op: "gte", value: "" };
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
  const [conditionJoin, setConditionJoin] = useState<"all" | "any">("all");
  const [conditions, setConditions] = useState<ConditionDraft[]>([newCondition()]);
  const [selectionCount, setSelectionCount] = useState("1");
  const [giftType, setGiftType] = useState<"catalog" | "custom">("catalog");
  const [manualTitle, setManualTitle] = useState("");
  const [manualCost, setManualCost] = useState("");
  const [manualWeight, setManualWeight] = useState("200");
  const [options, setOptions] = useState<GiftOption[]>([]);
  const [message, setMessage] = useState("");

  const count = Number(selectionCount);
  const normalizedConditions = conditions.map((condition) => ({
    ...condition,
    value: Number(condition.value),
    operand: Number(condition.operand),
  }));
  const conditionsAreValid = conditions.length > 0 && conditions.length <= 16 && conditions.every((condition) => {
    const value = Number(condition.value);
    const operand = Number(condition.operand);
    return condition.value.trim() !== "" && Number.isSafeInteger(value) && value >= 0 &&
      Number.isSafeInteger(operand) && operand >= 0 && (condition.math !== "divide" || operand > 0);
  });
  const costsAreValid = options.every((option) => {
    const cost = Number(option.cost);
    return option.cost.trim() !== "" && Number.isSafeInteger(cost) && cost > 0;
  });
  const canAdd = !disabled && conditionsAreValid && Number.isSafeInteger(count) && count > 0 &&
    count <= options.length && options.length <= maxOptions && costsAreValid;
  const choiceGroups = groups.filter((group) => group.policy === "choice");

  function addCatalogOption(title: string, sku: string) {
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
      return [...current, { source: "catalog", title, sku, cost: "" }];
    });
  }

  function addCustomOption() {
    const title = manualTitle.trim();
    const cost = Number(manualCost);
    const weightGrams = Number(manualWeight);
    if (!title || title.length > 180 || !Number.isSafeInteger(cost) || cost <= 0 ||
        !Number.isSafeInteger(weightGrams) || weightGrams < 1 || weightGrams > 50000) {
      setMessage("نام، هزینهٔ تأمین و وزن معتبر گیفت را وارد کنید.");
      return;
    }
    if (options.length >= maxOptions) {
      setMessage("ظرفیت گزینه‌های هدیهٔ این جشنواره تکمیل شده است.");
      return;
    }
    setOptions((current) => [...current, {
      source: "custom", title, sku: `MANUAL-GIFT-${makeId("g").toUpperCase()}`,
      cost: String(cost), weightGrams,
    }]);
    setManualTitle("");
    setManualCost("");
    setManualWeight("200");
    setMessage("");
  }

  function addGroup() {
    if (!canAdd) return;
    const compiledConditions = normalizedConditions.map(({ value, operand, ...condition }) => ({
      ...condition, value, operand,
    })) as Condition[];
    const isSimpleThreshold = conditionJoin === "all" && compiledConditions.length === 1 &&
      compiledConditions[0].math === "identity" && compiledConditions[0].operand === 0 &&
      compiledConditions[0].op === "gte" && ["subtotal", "quantity"].includes(compiledConditions[0].field);
    const firstCondition = compiledConditions[0];
    const title = isSimpleThreshold
      ? `هدیهٔ انتخابی · ${fields[firstCondition.field]} حداقل ${firstCondition.value.toLocaleString("fa-IR")}`
      : `هدیهٔ انتخابی · ${compiledConditions.length.toLocaleString("fa-IR")} شرط`;
    const group: Group = {
      id: `${isSimpleThreshold ? `gift-tier-${firstCondition.field}` : "gift-conditions"}-${makeId("g")}`,
      title,
      policy: "choice",
      limit: count,
      minSelections: count,
      lock: true,
      rules: options.map((option) => ({
        ...newRule(makeId("r")),
        title: option.title,
        description: option.source === "custom" ? "گیفت سفارشی؛ موجودی فیزیکی آن بیرون از کاتالوگ کالا مدیریت می‌شود." : "",
        action: "gift",
        sku: option.sku,
        cost: Number(option.cost),
        ...(option.source === "custom" ? { giftSource: "custom" as const, giftWeightGrams: option.weightGrams ?? 200 } : {}),
        join: conditionJoin,
        conditions: compiledConditions.map((condition) => ({ ...condition })),
      })),
    };
    const error = onAdd(group);
    if (error) {
      setMessage(error);
      return;
    }
    setConditions([newCondition()]);
    setConditionJoin("all");
    setSelectionCount("1");
    setOptions([]);
    setMessage("شرط و جایزه‌ها به پیش‌نویس افزوده شدند؛ برای اعمال، جشنواره را ذخیره و منتشر کنید.");
  }

  return (
    <section className={css.giftBuilder} aria-labelledby="gift-builder-title">
      <h3 id="gift-builder-title">تنظیم شرط و جایزه</h3>
      <p>شرط‌های واجدشدن را بسازید، جایزه‌ها را از کالاهای فروشگاه یا به‌صورت گیفت دستی وارد کنید و تعداد انتخاب مشتری را تعیین کنید.</p>
      <fieldset disabled={disabled || maxOptions <= 0} className={css.giftBuilderControls}>
        <fieldset className={css.giftBuilderConditionBox}>
          <legend>شرایط دریافت جایزه</legend>
          <label>
            رابطهٔ شرط‌ها
            <select value={conditionJoin} onChange={(event) => setConditionJoin(event.target.value as "all" | "any")}>
              <option value="all">همهٔ شرط‌ها برقرار باشند</option>
              <option value="any">حداقل یکی از شرط‌ها برقرار باشد</option>
            </select>
          </label>
          <div className={css.giftBuilderConditions}>
            {conditions.map((condition, index) => (
              <div className={css.giftBuilderConditionRow} key={index}>
                <label>
                  شاخص
                  <select value={condition.field} onChange={(event) => setConditions((current) => current.map((item, i) =>
                    i === index ? { ...item, field: event.target.value as Condition["field"] } : item))}>
                    {Object.entries(fields).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </label>
                <label>
                  محاسبه
                  <select value={condition.math} onChange={(event) => setConditions((current) => current.map((item, i) =>
                    i === index ? { ...item, math: event.target.value as Condition["math"] } : item))}>
                    {Object.entries(math).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </label>
                {condition.math !== "identity" && <label>
                  مقدار محاسبه
                  <input type="number" min="0" step="1" inputMode="numeric" value={condition.operand}
                    onChange={(event) => setConditions((current) => current.map((item, i) =>
                      i === index ? { ...item, operand: event.target.value } : item))} />
                </label>}
                <label>
                  مقایسه
                  <select value={condition.op} onChange={(event) => setConditions((current) => current.map((item, i) =>
                    i === index ? { ...item, op: event.target.value as Condition["op"] } : item))}>
                    {Object.entries(operators).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </label>
                <label>
                  مقدار
                  <input type="number" min="0" step="1" inputMode="numeric" value={condition.value}
                    onChange={(event) => setConditions((current) => current.map((item, i) =>
                      i === index ? { ...item, value: event.target.value } : item))} />
                </label>
                <button type="button" disabled={conditions.length <= 1}
                  onClick={() => setConditions((current) => current.filter((_, i) => i !== index))}>حذف شرط</button>
              </div>
            ))}
          </div>
          <button type="button" disabled={conditions.length >= 16} onClick={() => setConditions((current) => [...current, newCondition()])}>
            افزودن شرط دیگر
          </button>
          <small className={css.giftBuilderHint}>شاخص‌ها شامل مبلغ و تعداد سبد، ارسال، خرید قبلی، تعداد سفارش، وزن، بودجه و دفعات شرکت است. هدف‌گیری مشتری، دسته و کالا در بخش هدف‌گیری کمپین تنظیم می‌شود.</small>
        </fieldset>

        <div className={css.giftBuilderFields}>
          <label>
            مشتری چند جایزه انتخاب کند؟
            <input type="number" min="1" max={Math.max(1, options.length)} step="1" inputMode="numeric"
              value={selectionCount} onChange={(event) => setSelectionCount(event.target.value)} />
          </label>
          <label>
            نوع جایزه
            <select value={giftType} onChange={(event) => setGiftType(event.target.value as "catalog" | "custom")}>
              <option value="catalog">کالای موجود در فروشگاه</option>
              <option value="custom">گیفتی که خودمان تعریف می‌کنیم</option>
            </select>
          </label>
        </div>

        <h4>گزینه‌های جایزه</h4>
        {giftType === "catalog" ? <VariantPicker add={addCatalogOption} /> : <div className={css.giftBuilderManualFields}>
          <label>نام گیفت<input maxLength={180} value={manualTitle} onChange={(event) => setManualTitle(event.target.value)} placeholder="مثلاً گیفت رژ و رژگونه قرمز اناری" /></label>
          <label>هزینهٔ تأمین هر عدد (تومان)<input type="number" min="1" step="1" inputMode="numeric" value={manualCost} onChange={(event) => setManualCost(event.target.value)} /></label>
          <label>وزن تقریبی هر عدد (گرم)<input type="number" min="1" max="50000" step="1" inputMode="numeric" value={manualWeight} onChange={(event) => setManualWeight(event.target.value)} /></label>
          <button type="button" onClick={addCustomOption}>افزودن گیفت دستی</button>
          <small className={css.giftBuilderHint}>گیفت دستی در کاتالوگ و موجودی کالا ثبت نمی‌شود؛ هزینه‌اش در بودجهٔ جشنواره و وزنش در برآورد ارسال محاسبه می‌شود.</small>
        </div>}

        {options.length > 0 && <div className={css.giftBuilderOptions}>
          {options.map((option, index) => <article key={option.sku} className={css.giftBuilderOption}>
            <strong>{option.title}</strong>
            <small>{option.source === "custom" ? "گیفت دستی" : <bdi>{option.sku}</bdi>}</small>
            <label>
              {option.source === "custom" ? "هزینهٔ تأمین هر گیفت (تومان)" : "بهای تأمین هر هدیه (تومان)"}
              <input type="number" min="1" step="1" inputMode="numeric" value={option.cost}
                onChange={(event) => setOptions((current) => current.map((item, itemIndex) =>
                  itemIndex === index ? { ...item, cost: event.target.value } : item))} />
            </label>
            {option.source === "custom" && <small>وزن: {option.weightGrams?.toLocaleString("fa-IR")} گرم</small>}
            <button type="button" onClick={() => setOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))}>حذف جایزه</button>
          </article>)}
        </div>}
        {!options.length && <p className={css.giftBuilderHint}>از کاتالوگ یک کالا انتخاب کنید یا نوع جایزه را روی گیفت دستی بگذارید.</p>}
        {count > options.length && <p role="alert">به تعداد انتخاب مشتری، گزینهٔ جایزه اضافه کنید.</p>}
        {options.some((option) => !option.cost || Number(option.cost) <= 0) &&
          <p role="alert">هزینهٔ تأمین همهٔ جایزه‌ها را وارد کنید تا بودجهٔ جشنواره درست محاسبه شود.</p>}
        {maxOptions < 64 && <p role="note">در این جشنواره حداکثر {maxOptions.toLocaleString("fa-IR")} جایزهٔ دیگر قابل افزودن است.</p>}
        <button type="button" disabled={!canAdd} onClick={addGroup}>افزودن شرط و جایزه‌ها به جشنواره</button>
      </fieldset>
      {choiceGroups.length > 0 && <div className={css.giftBuilderCurrent}>
        <h4>گروه‌های جایزهٔ موجود</h4>
        {choiceGroups.map((group) => <article key={group.id} className={css.giftBuilderOption}>
          <strong>{group.title}</strong>
          <span>{group.rules.map((rule) => rule.title).join("، ")}</span>
          <small>{(group.minSelections ?? 0).toLocaleString("fa-IR")} انتخاب لازم · حداکثر {group.limit.toLocaleString("fa-IR")} گزینه از {group.rules.length.toLocaleString("fa-IR")}</small>
        </article>)}
      </div>}
      {message && <p role="status">{message}</p>}
      {disabled && <p role="status">حداکثر تعداد گروه‌های این جشنواره تکمیل شده است.</p>}
    </section>
  );
}
