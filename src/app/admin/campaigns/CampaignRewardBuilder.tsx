"use client";

import { useState } from "react";
import { type Definition, type Rule } from "@/campaigns/definition";
import { newRule } from "@/campaigns/templates";
import VariantPicker from "./VariantPicker";
import css from "./studio.module.css";

type Group = Definition["groups"][number];
type Condition = Rule["conditions"][number];
type RewardKind = "catalog" | "custom" | "fixed" | "percent" | "shipping";
type DraftReward = {
  rule: Rule;
  label: string;
};

function uid(prefix: "g" | "r") {
  return prefix + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
}

function numberValue(value: string) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

export default function CampaignRewardBuilder({
  disabled = false,
  maxOptions = 64,
  onAdd,
}: {
  disabled?: boolean;
  maxOptions?: number;
  onAdd: (group: Group) => string | undefined;
}) {
  const [groupTitle, setGroupTitle] = useState("");
  const [conditionEnabled, setConditionEnabled] = useState(true);
  const [conditionField, setConditionField] = useState<"subtotal" | "quantity">("subtotal");
  const [conditionValue, setConditionValue] = useState("");
  const [selectionMode, setSelectionMode] = useState<"automatic" | "choice">("automatic");
  const [selectionCount, setSelectionCount] = useState("1");
  const [kind, setKind] = useState<RewardKind>("catalog");
  const [rewardTitle, setRewardTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sku, setSku] = useState("");
  const [amount, setAmount] = useState("");
  const [cap, setCap] = useState("");
  const [cost, setCost] = useState("0");
  const [quantity, setQuantity] = useState("1");
  const [stock, setStock] = useState("");
  const [weight, setWeight] = useState("200");
  const [rewards, setRewards] = useState<DraftReward[]>([]);
  const [message, setMessage] = useState("");

  const canAddReward = !disabled && rewards.length < maxOptions;
  function addReward() {
    const title = rewardTitle.trim();
    const parsedCost = numberValue(cost);
    const rewardQuantity = numberValue(quantity);
    if (!title || title.length > 180 || parsedCost === undefined || rewardQuantity === undefined ||
        rewardQuantity < 1 || rewardQuantity > 1000 ||
        ((kind === "catalog" || kind === "custom") && parsedCost < 1)) {
      setMessage("عنوان، هزینهٔ جایزه و تعداد معتبر را وارد کنید.");
      return;
    }
    const next = newRule(uid("r"));
    next.title = title;
    next.description = description.trim();
    next.cost = parsedCost;
    if (conditionEnabled) {
      const threshold = numberValue(conditionValue);
      if (threshold === undefined) {
        setMessage("مقدار شرط را به‌صورت عدد صحیح وارد کنید.");
        return;
      }
      const condition: Condition = {
        field: conditionField,
        math: "identity",
        operand: 0,
        op: "gte",
        value: threshold,
      };
      next.conditions = [condition];
    }
    if (kind === "catalog") {
      if (!sku.trim()) {
        setMessage("تنوع کالای جایزه را انتخاب کنید.");
        return;
      }
      next.action = "gift";
      next.sku = sku.trim();
      next.giftQuantity = rewardQuantity;
    } else if (kind === "custom") {
      const initialStock = numberValue(stock);
      const grams = numberValue(weight);
      if (initialStock === undefined || initialStock > 1_000_000 || grams === undefined || grams < 1 || grams > 50_000) {
        setMessage("موجودی اولیه و وزن گیفت دستی را درست وارد کنید.");
        return;
      }
      next.action = "gift";
      next.giftSource = "custom";
      next.sku = `MANUAL-GIFT-${crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()}`;
      next.giftQuantity = rewardQuantity;
      next.giftStock = initialStock;
      next.giftWeightGrams = grams;
    } else if (kind === "fixed") {
      const value = numberValue(amount);
      if (value === undefined || value < 1) {
        setMessage("مبلغ تخفیف را وارد کنید.");
        return;
      }
      next.action = "fixed";
      next.amount = value;
    } else if (kind === "percent") {
      const value = numberValue(amount);
      const maximumDiscount = numberValue(cap);
      if (value === undefined || value < 1 || value > 100 || maximumDiscount === undefined || maximumDiscount < 1) {
        setMessage("درصد تخفیف و سقف آن را درست وارد کنید.");
        return;
      }
      next.action = "percent";
      next.amount = value;
      next.cap = maximumDiscount;
      next.base = "subtotal";
    } else {
      next.action = "shipping";
      next.amount = Number.MAX_SAFE_INTEGER;
    }
    setRewards((current) => [...current, { rule: next, label: title }]);
    setRewardTitle("");
    setDescription("");
    setSku("");
    setAmount("");
    setCap("");
    setCost("0");
    setQuantity("1");
    setStock("");
    setWeight("200");
    setMessage("");
  }

  function addGroup() {
    const title = groupTitle.trim();
    const minimum = numberValue(selectionCount);
    if (!title || title.length > 180 || !rewards.length || !minimum || minimum > rewards.length) {
      setMessage("نام شرط، حداقل انتخاب و دست‌کم یک جایزه را بررسی کنید.");
      return;
    }
    const group: Group = {
      id: uid("g"),
      title,
      policy: selectionMode === "choice" ? "choice" : "cumulative",
      limit: selectionMode === "choice" ? rewards.length : 1,
      ...(selectionMode === "choice" ? { minSelections: minimum } : {}),
      lock: selectionMode === "choice",
      rules: rewards.map(({ rule }) => rule),
    };
    const error = onAdd(group);
    if (error) {
      setMessage(error);
      return;
    }
    setGroupTitle("");
    setConditionEnabled(true);
    setConditionValue("");
    setSelectionMode("automatic");
    setSelectionCount("1");
    setRewards([]);
    setMessage("قانون ذخیره‌نشده به پیش‌نویس افزوده شد؛ برای اعمال، نسخه را ذخیره و فعال کنید.");
  }

  return <section className={css.giftBuilder} aria-labelledby="campaign-reward-builder-title">
    <h3 id="campaign-reward-builder-title">تعریف شرط و جایزه</h3>
    <p>یک شرط بسازید، یک یا چند نتیجه به آن اضافه کنید و مشخص کنید جایزه خودکار باشد یا مشتری از میان گزینه‌ها انتخاب کند.</p>
    <fieldset disabled={disabled || maxOptions <= 0} className={css.giftBuilderControls}>
      <label>عنوان شرط و جایزه
        <input value={groupTitle} maxLength={180} onChange={(event) => setGroupTitle(event.target.value)} placeholder="مثلاً هدیهٔ خرید بالای مبلغ تعیین‌شده" />
      </label>
      <label><input type="checkbox" checked={conditionEnabled} onChange={(event) => setConditionEnabled(event.target.checked)} />
        این جایزه شرط داشته باشد
      </label>
      {conditionEnabled && <div className={css.giftBuilderConditionRow}>
        <label>شرط بر اساس
          <select value={conditionField} onChange={(event) => setConditionField(event.target.value as "subtotal" | "quantity")}>
            <option value="subtotal">جمع کالاهای سبد (تومان)</option>
            <option value="quantity">تعداد کالاها</option>
          </select>
        </label>
        <label>حداقل مقدار
          <input type="number" min="0" step="1" inputMode="numeric" value={conditionValue} onChange={(event) => setConditionValue(event.target.value)} />
        </label>
      </div>}
      <label>اعطای جایزه
        <select value={selectionMode} onChange={(event) => setSelectionMode(event.target.value as "automatic" | "choice")}>
          <option value="automatic">همهٔ جایزه‌های واجدشرایط خودکار اعمال شوند</option>
          <option value="choice">مشتری از میان گزینه‌ها انتخاب کند</option>
        </select>
      </label>
      {selectionMode === "choice" && <label>حداقل تعداد گزینه‌ای که مشتری انتخاب کند
        <input type="number" min="1" max={Math.max(1, rewards.length)} value={selectionCount} onChange={(event) => setSelectionCount(event.target.value)} />
      </label>}
      <hr />
      <h4>افزودن جایزه</h4>
      <label>نوع جایزه
        <select value={kind} onChange={(event) => setKind(event.target.value as RewardKind)}>
          <option value="catalog">کالای فروشگاه</option>
          <option value="custom">گیفت دستی</option>
          <option value="fixed">تخفیف مبلغی</option>
          <option value="percent">تخفیف درصدی</option>
          <option value="shipping">ارسال رایگان</option>
        </select>
      </label>
      <label>عنوان جایزه
        <input value={rewardTitle} maxLength={180} onChange={(event) => setRewardTitle(event.target.value)} placeholder="نامی که مشتری می‌بیند" />
      </label>
      <label>توضیح کوتاه (اختیاری)
        <input value={description} maxLength={1200} onChange={(event) => setDescription(event.target.value)} />
      </label>
      {kind === "catalog" && <>
        <VariantPicker add={(name, selectedSku) => { setSku(selectedSku); setRewardTitle((current) => current || name); }} />
        <label>شناسهٔ تنوع انتخاب‌شده<input value={sku} readOnly /></label>
        <label>تعداد این جایزه در هر سفارش واجدشرایط
          <input type="number" min="1" max="1000" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
        </label>
        <label>هزینهٔ تأمین هر واحد (تومان)
          <input type="number" min="1" step="1" value={cost} onChange={(event) => setCost(event.target.value)} />
        </label>
      </>}
      {kind === "custom" && <>
        <label>تعداد هر سفارش واجدشرایط<input type="number" min="1" max="1000" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
        <label>موجودی اولیهٔ گیفت<input type="number" min="0" max="1000000" value={stock} onChange={(event) => setStock(event.target.value)} /></label>
        <label>هزینهٔ تأمین هر واحد (تومان)<input type="number" min="1" step="1" value={cost} onChange={(event) => setCost(event.target.value)} /></label>
        <label>وزن هر واحد (گرم)<input type="number" min="1" max="50000" value={weight} onChange={(event) => setWeight(event.target.value)} /></label>
        <small>موجودی این گیفت در هر نسخهٔ مالی جداگانه ثبت و هنگام سفارش به‌صورت امن رزرو می‌شود.</small>
      </>}
      {kind === "fixed" && <label>مبلغ تخفیف (تومان)<input type="number" min="1" step="1" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>}
      {kind === "percent" && <>
        <label>درصد تخفیف<input type="number" min="1" max="100" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <label>حداکثر مبلغ تخفیف (تومان)<input type="number" min="1" step="1" value={cap} onChange={(event) => setCap(event.target.value)} /></label>
      </>}
      <button type="button" disabled={!canAddReward} onClick={addReward}>افزودن این جایزه</button>
      {rewards.length > 0 && <ul>
        {rewards.map(({ rule, label }, index) => <li key={rule.id}>
          {label} · {rule.action === "gift" ? `تعداد ${rule.giftQuantity ?? 1}` : rule.action}
          {rule.action === "gift" && rule.giftSource === "custom" ? `· موجودی ${rule.giftStock ?? 0}` : ""}
          <button type="button" onClick={() => setRewards((current) => current.filter((_, i) => i !== index))}>حذف</button>
        </li>)}
      </ul>}
      <button type="button" disabled={!rewards.length} onClick={addGroup}>افزودن شرط و جایزه به پیش‌نویس</button>
      <p role="status">{message}</p>
    </fieldset>
  </section>;
}
