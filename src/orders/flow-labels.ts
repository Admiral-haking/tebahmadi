const STATUS_LABELS: Record<string, string> = {
  draft: "پیش‌نویس",
  new: "ثبت‌شده",
  created: "ثبت‌شده",
  pending: "در انتظار پرداخت",
  awaiting: "در انتظار",
  awaiting_payment: "در انتظار پرداخت",
  requested_payment: "در انتظار پرداخت",
  paid: "پرداخت‌شده",
  payment_success: "پرداخت‌شده",
  confirmed: "تأییدشده",
  accepted: "تأییدشده",
  processing: "در حال پردازش",
  in_progress: "در حال آماده‌سازی",
  preparing: "در حال آماده‌سازی",
  packing: "در حال بسته‌بندی",
  packaged: "بسته‌بندی‌شده",
  packed: "بسته‌بندی‌شده",
  ready_to_ship: "آمادهٔ ارسال",
  ready_for_dispatch: "آمادهٔ ارسال",
  packed_posted: "ارسال‌شده",
  packaged_posted: "ارسال‌شده",
  shipped: "ارسال‌شده",
  posted: "ارسال‌شده",
  delivered: "تحویل‌شده",
  completed: "تحویل‌شده",
  order_finished: "تحویل‌شده",
  canceled: "لغوشده",
  cancelled: "لغوشده",
  cancel: "لغوشده",
  refunded: "بازپرداخت‌شده",
  returned: "مرجوع‌شده",
  failed: "ناموفق",
  rejected: "ردشده",
  on_hold: "متوقف‌شده",
};

const SERVICE_LABELS: Record<string, string> = {
  site: "سایت",
  website: "سایت",
  web: "سایت",
  marketplace: "بازارگاه",
  dgk: "دیجی‌کالا",
  digikala: "دیجی‌کالا",
  snapp: "اسنپ‌شاپ",
  snp: "اسنپ‌شاپ",
  snappshop: "اسنپ‌شاپ",
  basalaam: "باسلام",
  basalam: "باسلام",
  bsl: "باسلام",
  torob: "ترب",
};

function normalizedCode(value: string) {
  const suffix = value.trim().toLowerCase().split(/[:/]/).filter(Boolean).at(-1) ?? "";
  return suffix.replace(/[\s-]+/g, "_").replace(/[^a-z0-9_]/g, "");
}

export function getOrderFlowStatusLabel(value?: string | null) {
  const raw = value?.trim();
  if (!raw) return "وضعیت ثبت نشده";
  if (/[\u0600-\u06ff]/u.test(raw)) return raw;
  return STATUS_LABELS[normalizedCode(raw)] ?? "در حال بررسی";
}

export function getOrderSourceLabel(value?: string | null) {
  const raw = value?.trim();
  if (!raw) return "سایت";
  if (/[\u0600-\u06ff]/u.test(raw)) return raw;
  return SERVICE_LABELS[raw.toLowerCase()] ?? "سامانهٔ بیرونی";
}
