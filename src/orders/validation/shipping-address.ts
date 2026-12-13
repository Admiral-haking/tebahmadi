import { normalizeDigits, normalizePersianText } from "@/lib/format";
import { isCityInProvince, PROVINCE_NAMES } from "@/utils/location";

export type ShippingAddressInput = {
  fname?: string | null;
  lname?: string | null;
  phone?: string | null;
  state?: string | null;
  city?: string | null;
  address?: string | null;
  postalCode?: string | null;
};

export type NormalizedShippingAddress = {
  fname: string;
  lname: string;
  phone: string;
  state: string;
  city: string;
  address: string;
  postalCode: string;
};

type ShippingAddressResult =
  | { success: true; data: NormalizedShippingAddress }
  | { success: false; error: string };

export function normalizeIranianMobile(value: string): string | null {
  let digits = normalizeDigits(value).trim();
  if (!/^[+\d\s().-]+$/.test(digits)) return null;
  digits = digits.replace(/^00/, "+").replace(/[^+\d]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);

  if (/^09\d{9}$/.test(digits)) return `+98${digits.slice(1)}`;
  if (/^9\d{9}$/.test(digits)) return `+98${digits}`;
  if (/^98\d{10}$/.test(digits)) return `+${digits}`;
  return null;
}

export function normalizeAndValidateShippingAddress(input?: ShippingAddressInput | null): ShippingAddressResult {
  if (!input) return { success: false, error: "اطلاعات گیرنده را کامل کنید." };

  const fname = normalizePersianText(input.fname ?? "").trim();
  const lname = normalizePersianText(input.lname ?? "").trim();
  const state = normalizePersianText(input.state ?? "").trim();
  const city = normalizePersianText(input.city ?? "").trim();
  const address = normalizePersianText(input.address ?? "").trim();
  const postalCode = normalizeDigits(input.postalCode?.trim() ?? "").replace(/[\s-]/g, "");
  const phone = normalizeIranianMobile(input.phone ?? "");

  if (!fname) return { success: false, error: "نام گیرنده را وارد کنید." };
  if (!lname) return { success: false, error: "نام خانوادگی گیرنده را وارد کنید." };
  if (!phone) return { success: false, error: "شماره موبایل گیرنده معتبر نیست." };
  if (!state) return { success: false, error: "استان را انتخاب کنید." };
  if (!PROVINCE_NAMES.includes(state)) return { success: false, error: "استان انتخاب‌شده معتبر نیست." };
  if (!city || !isCityInProvince(city, state)) return { success: false, error: "شهر با استان انتخاب‌شده هم‌خوانی ندارد." };
  if (!address) return { success: false, error: "نشانی کامل محل تحویل را وارد کنید." };
  if (!/^\d{10}$/.test(postalCode)) return { success: false, error: "کد پستی باید ۱۰ رقم باشد." };

  return {
    success: true,
    data: { fname, lname, phone, state, city, address, postalCode },
  };
}
