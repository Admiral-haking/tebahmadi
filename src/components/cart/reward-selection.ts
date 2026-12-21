export type RewardChoice = {
  id: string;
  group: string;
  limit: number;
  locked: boolean;
  confirmed: boolean;
  replaces: string[];
  excludes: string[];
  requires: string[];
  reason: string;
};

type SelectionPlan =
  | { kind: "apply" }
  | { kind: "confirm"; conflicts: string[] }
  | { kind: "blocked"; message: string };

// This only explains UI changes. The server evaluates every selection again.
export function planRewardSelection(
  options: RewardChoice[], selected: string[], id: string, checked: boolean,
): SelectionPlan {
  const option = options.find(item => item.id === id);
  if (!option || option.locked) {
    return { kind: "blocked", message: "این انتخاب در دسترس نیست یا قفل شده است." };
  }
  const active = options.filter(item => item.confirmed || selected.includes(item.id));
  if (!checked) {
    if (active.some(item => item.id !== id && item.requires.includes(id))) {
      return { kind: "blocked", message: "ابتدا هدیه‌های وابسته به این انتخاب را حذف کنید." };
    }
    return { kind: "apply" };
  }
  if (["موجودی کافی نیست", "موجودی مشترک کافی نیست", "شرط برقرار نیست",
    "وابستگی برقرار نیست", "بودجه کافی نیست", "انتخاب قفل شده",
    "مرحله قبلی کامل نشده", "خارج از زمان اجرا"].includes(option.reason)) {
    return { kind: "blocked", message: option.reason };
  }
  const conflicts = active.filter(item => item.id !== id && (
    option.replaces.includes(item.id) || option.excludes.includes(item.id) ||
    item.excludes.includes(id) || (item.group === option.group && option.limit === 1)
  ));
  if (conflicts.some(item => item.locked || item.confirmed)) {
    return { kind: "blocked", message: "این انتخاب با هدیهٔ ثبت‌شده یا قفل‌شده سازگار نیست." };
  }
  if (active.some(item => !conflicts.includes(item) && item.id !== id &&
    item.requires.some(required => conflicts.some(conflict => conflict.id === required)))) {
    return { kind: "blocked", message: "ابتدا هدیه‌های وابسته به انتخاب قبلی را حذف کنید." };
  }
  const groupCount = active.filter(item => item.group === option.group &&
    item.id !== id && !conflicts.includes(item)).length;
  if (groupCount >= option.limit) {
    return { kind: "blocked", message: "سقف انتخاب این گروه تکمیل است." };
  }
  return conflicts.length ? { kind: "confirm", conflicts: conflicts.map(item => item.id) } : { kind: "apply" };
}
