import {
  definition,
  scenario,
  type Definition,
  type Rule,
  type Scenario,
} from "./definition";
import { matchesTargeting } from "./targeting";
import { evaluateFormula } from "./formula";
import { nextWorkflowGroup } from "./workflow-transitions";
function safe(n: bigint) {
  const v = Number(n);
  if (!Number.isSafeInteger(v)) throw Error("مقدار خارج از محدوده");
  return v;
}
function match(r: Rule, s: Scenario) {
  const checks = r.conditions.map((c) => {
    const a = BigInt(s.values[c.field]),
      b = BigInt(c.operand);
    let result: number;
    try {
      result = c.formula ? evaluateFormula(c.formula, s.values) : safe(
      {
        identity: () => a,
        add: () => a + b,
        subtract: () => a - b,
        multiply: () => a * b,
        divide: () => a / b,
        percent: () => (a * b) / BigInt(100),
        min: () => (a < b ? a : b),
        max: () => (a > b ? a : b),
      }[c.math](),
      );
    } catch {
      // An invalid calculation must never grant a benefit or interrupt checkout.
      return { result: null, pass: false };
    }
    const v = c.value;
    return {
      result,
      pass: {
        eq: result === v,
        ne: result !== v,
        gte: result >= v,
        lte: result <= v,
        gt: result > v,
        lt: result < v,
      }[c.op],
    };
  });
  const results = new Map<string, boolean>();
  function combine(
    parent: string | undefined,
    join: Rule["join"],
    count: number,
  ) {
    const inputs = [
      ...checks
        .filter((_, i) => r.conditions[i].parent === parent)
        .map((c) => c.pass),
      ...r.branches
        .filter((b) => b.parent === parent)
        .map((b) => results.get(b.id)!),
    ];
    const n = inputs.filter(Boolean).length;
    return {
      all: n === inputs.length,
      any: n > 0,
      none: n === 0,
      min: n >= count,
      max: n <= count,
      exact: n === count,
      xor: n === 1,
    }[join];
  }
  for (const b of [...r.branches].reverse())
    results.set(b.id, combine(b.id, b.join, b.count));
  return { checks, pass: checks.every(c => c.result !== null) && combine(undefined, r.join, r.count) };
}
function compute(r: Rule, s: Scenario) {
  if (r.action === "percent")
    return Number(
      [
        BigInt(r.cap),
        (BigInt(s.values[r.base]) * BigInt(r.amount)) / BigInt(100),
      ].reduce((a, b) => (a < b ? a : b)),
    );
  if (r.action === "shipping") return Math.min(s.values.shipping, r.amount);
  return r.action === "fixed" ? r.amount : 0;
}
function totals(items: Rule[], s: Scenario) {
  let { subtotal, shipping } = s.values;
  let cost = BigInt(0);
  const effects = items.map((r) => {
    const value = compute(r, s);
    const amount = Math.min(
      r.action === "shipping" ? shipping : subtotal,
      value,
    );
    if (r.action === "shipping") shipping -= amount;
    else subtotal -= amount;
    const rewardUnits = r.action === "gift" ? (r.giftQuantity ?? 1) : 1;
    cost += BigInt(amount) + BigInt(r.cost) * BigInt(rewardUnits);
    return { id: r.id, action: r.action, amount, title: r.title };
  });
  return {
    effects,
    cost: safe(cost),
    subtotal,
    shipping,
    payable: safe(BigInt(subtotal) + BigInt(shipping)),
  };
}
export function evaluate(raw: Definition, input: Scenario) {
  const d = definition.parse(raw),
    s = scenario.parse(input);
  const active = !!(
    d.start &&
    d.end &&
    Date.parse(d.start) <= Date.parse(s.at) &&
    Date.parse(s.at) < Date.parse(d.end) &&
    matchesTargeting(d.targeting, s.target ?? { guest: true, lines: [] })
  );
  const stocks = new Map<string, number>();
  for (const r of d.groups.flatMap((g) => g.rules)) {
    if (r.action !== "gift" || !r.sku) continue;
    if (!stocks.has(r.sku)) stocks.set(r.sku, s.stock[r.id] ?? 0);
  }
  if (active) {
    if (d.freight !== null) s.values.shipping = d.freight;
    for (const [id, n] of Object.entries(s.quantities)) {
      if (!n) continue;
      const line = d.prices.find((p) => p.id === id);
      if (!line || line.price === null)
        throw Error("قیمت کالای انتخابی تعیین نشده است");
      const value = BigInt(line.price) * BigInt(n);
      s.values.subtotal = safe(BigInt(s.values.subtotal) + value);
      s.values.eligible = safe(BigInt(s.values.eligible) + value);
      s.values.quantity = safe(BigInt(s.values.quantity) + BigInt(n));
    }
  }
  let chosen: Rule[] = [];
  const trace = [] as {
    id: string;
    checks: { pass: boolean; result: number | null }[];
    reason: string;
  }[];
  const selectionRequirements: {
    groupId: string;
    title: string;
    minimum: number;
    selected: number;
  }[] = [];
  const unavailableRequirements: {
    groupId: string;
    title: string;
    ruleId: string;
    ruleTitle: string;
    reason: string;
  }[] = [];
  let nextGroup = 0;
  for (const [groupIndex, g] of d.groups.entries()) {
    if (groupIndex !== nextGroup) {
      if (active && g.lock && g.rules.some(rule => s.confirmed.includes(rule.id)))
        throw Error("انتخاب قطعی دیگر معتبر نیست؛ ابتدا قفل باید بررسی شود");
      for (const rule of g.rules) trace.push({ id: rule.id, checks: [], reason: "مسیر اجرا نشده" });
      continue;
    }
    const before = chosen;
    const locked =
      active && g.lock ? g.rules.filter((r) => s.confirmed.includes(r.id)) : [];
    const options = g.rules.filter((r) => {
      const test = match(r, s);
      const reason = !active
        ? "خارج از زمان اجرا"
        : !test.pass
          ? "شرط برقرار نیست"
          : r.requires.some((x) => !chosen.some((c) => c.id === x))
            ? "وابستگی برقرار نیست"
            : r.action === "gift" &&
                (!r.sku || (stocks.get(r.sku) ?? 0) < (r.giftQuantity ?? 1))
              ? "موجودی کافی نیست"
              : locked.length && !locked.includes(r)
                ? "انتخاب قفل شده"
                : g.policy === "choice" &&
                    !locked.length &&
                    !s.selected.includes(r.id)
                  ? "در انتظار انتخاب"
                  : "واجد شرایط";
      trace.push({ id: r.id, checks: test.checks, reason });
      return reason === "واجد شرایط";
    });
    const p = g.policy;
    const score = (r: Rule) =>
      p === "highest"
        ? r.tier
        : p === "lowest"
          ? -r.tier
          : p === "priority"
            ? r.priority
            : p === "best"
              ? totals([r], s).effects[0].amount
              : p === "cheapest"
                ? -totals([r], s).cost
                : 0;
    if (p === "last") options.reverse();
    else options.sort((a, b) => score(b) - score(a));
    if (options.length && (p === "weighted" || p === "random")) {
      const weight = (r: Rule) => (p === "weighted" ? r.weight : 1);
      let ticket =
        (s.draw / 1000000) * options.reduce((n, r) => n + weight(r), 0);
      const i = options.findIndex((r) => (ticket -= weight(r)) < 0);
      options.push(...options.splice(0, i));
    }
    const limit = ["cumulative", "minimum", "budget", "sequential"].includes(p)
      ? Infinity
      : ["maximum", "choice", "exact"].includes(p)
        ? g.limit
        : 1;
    let n = 0;
    for (const r of options) {
      const row = trace.find((t) => t.id === r.id)!;
      const next = [...chosen.filter((c) => !r.replaces.includes(c.id)), r];
      if (n >= limit) {
        row.reason = "محدودیت انتخاب";
        continue;
      }
      if (p === "sequential" && g.rules[n] !== r) {
        row.reason = "مرحله قبلی کامل نشده";
        continue;
      }
      if (
        next.some(
          (c) =>
            c.requires.some((x) => !next.some((v) => v.id === x)) ||
            c.excludes.some((x) => next.some((v) => v.id === x)),
        ) ||
        chosen.some(
          (c) =>
            r.replaces.includes(c.id) &&
            s.confirmed.includes(c.id) &&
            d.groups.some((group) => group.lock && group.rules.includes(c)),
        )
      ) {
        row.reason = "تعارض با انتخاب دیگر";
        continue;
      }
      if (
        r.action === "gift" &&
        next
          .filter((c) => c.action === "gift" && c.sku === r.sku)
          .reduce((count, c) => count + (c.giftQuantity ?? 1), 0) >
          (stocks.get(r.sku) ?? 0)
      ) {
        row.reason = "موجودی مشترک کافی نیست";
        continue;
      }
      if (totals(next, s).cost > s.values.budget) {
        row.reason = "بودجه کافی نیست";
        continue;
      }
      chosen = next;
      n++;
      row.reason = "انتخاب شد";
    }
    if (p === "cumulative") {
      for (const rule of g.rules) {
        const row = trace.find((item) => item.id === rule.id)!;
        if ((rule.action === "gift" || rule.action === "shipping") &&
            ["موجودی کافی نیست", "موجودی مشترک کافی نیست", "بودجه کافی نیست"].includes(row.reason))
          unavailableRequirements.push({ groupId: g.id, title: g.title, ruleId: rule.id,
            ruleTitle: rule.title, reason: row.reason });
      }
    }
    if (p === "choice" && g.minSelections) {
      const conditionPassed = g.rules.some((rule) => {
        const row = trace.find((item) => item.id === rule.id)!;
        return row.reason !== "شرط برقرار نیست" && row.reason !== "خارج از زمان اجرا" &&
          row.reason !== "وابستگی برقرار نیست" && row.checks.every(check => check.pass);
      });
      const available = g.rules.filter(rule => {
        const reason = trace.find(row => row.id === rule.id)?.reason;
        return reason === "در انتظار انتخاب" || reason === "انتخاب شد";
      }).length;
      if (conditionPassed && available < g.minSelections)
        unavailableRequirements.push({ groupId: g.id, title: g.title, ruleId: g.id,
          ruleTitle: g.title, reason: "تعداد هدیه‌های دارای موجودی یا بودجه کافی نیست" });
      else if (conditionPassed && n < g.minSelections)
        selectionRequirements.push({
          groupId: g.id,
          title: g.title,
          minimum: g.minSelections,
          selected: n,
        });
    }
    if ((p === "minimum" || p === "exact") && n < g.limit) chosen = before;
    if (locked.some((r) => !chosen.includes(r)))
      throw Error("انتخاب قطعی دیگر معتبر نیست؛ ابتدا قفل باید بررسی شود");
    const destination = active ? nextWorkflowGroup(d.transitions ?? [], g.id, new Set(chosen.map(rule => rule.id))) : undefined;
    nextGroup = destination === null ? d.groups.length : destination === undefined
      ? groupIndex + 1 : d.groups.findIndex(group => group.id === destination);
  }
  for (const row of trace)
    if (row.reason === "انتخاب شد" && !chosen.some((r) => r.id === row.id))
      row.reason = "جایگزینی یا نرسیدن به حد نصاب";
  const final = totals(chosen, s);
  return {
    active,
    values: s.values,
    trace,
    selectionRequirements,
    unavailableRequirements,
    ...final,
    remaining: s.values.budget - final.cost,
  };
}
