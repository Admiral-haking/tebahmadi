export const TAPIN_STATUS_LABELS: Record<number, string> = {
  [-100]: 'در انتظار بررسی پستی',
  [-1]: 'در حال بررسی پستی',
  0: 'ثبت‌شده و در انتظار بررسی',
  1: 'آمادهٔ چاپ برچسب',
  2: 'آمادهٔ تحویل به پست',
  3: 'خطا در اعلام آماده‌بودن',
  4: 'عدم حضور فروشگاه',
  5: 'تحویل پست شد',
  6: 'پذیرش در مبدأ انجام نشد',
  7: 'تحویل گیرنده شد',
  8: 'در انتظار مراجعه به باجهٔ پستی',
  9: 'تحویل در مقصد انجام نشد',
  10: 'در حال بازگشت به فرستنده',
  11: 'به فرستنده بازگشت',
  12: 'مرسوله آسیب‌دیده',
  13: 'رسیده به استان مقصد',
  14: 'تحویل به نامه‌رسان',
  15: 'تلاش نخست برای تحویل',
  16: 'تلاش دوم برای تحویل',
  17: 'تحویل در صندوق پستی',
  18: 'مغایرت یا کسری مرسوله',
  50: 'در حال جمع‌آوری مرسوله',
  70: 'تأییدشدهٔ مدیر مالی تاپین',
  71: 'تسویه‌شدهٔ مدیر مالی تاپین',
  72: 'تسویه‌شده با پست',
  74: 'وضعیت نامشخص',
  80: 'حذف شده',
  81: 'نیازمند تعیین تکلیف',
  82: 'پذیرش پستی ثبت شد',
  83: 'تأیید برگشتی',
  100: 'در انتظار پاسخ پستی',
  101: 'در حال به‌روزرسانی وضعیت',
  102: 'مرسوله به فرستنده بازگشت',
  103: 'پیش‌ثبت مرسوله',
};

export function tapinStatusLabel(status: number) {
  return TAPIN_STATUS_LABELS[status] ?? `وضعیت ${status}`;
}

export type TapinStatusTone = 'info' | 'success' | 'warning' | 'error' | 'neutral';

export const TAPIN_TERMINAL_STATUSES = [7, 11, 17, 80, 83, 102] as const;

export type TapinStatusPresentation = {
  label: string;
  customerMessage: string;
  nextStep: string;
  tone: TapinStatusTone;
};

const DEFAULT_PRESENTATION: TapinStatusPresentation = {
  label: 'در انتظار دریافت وضعیت',
  customerMessage: 'وضعیت مرسوله هنوز از شرکت پستی دریافت نشده است.',
  nextStep: 'همگام‌سازی وضعیت را دوباره انجام دهید.',
  tone: 'neutral',
};

const TAPIN_STATUS_PRESENTATIONS: Record<number, TapinStatusPresentation> = {
  [-100]: {
    label: TAPIN_STATUS_LABELS[-100],
    customerMessage: 'درخواست ارسال در حال بررسی است.',
    nextStep: 'پاسخ سرویس پستی را بررسی و بعداً دوباره همگام‌سازی کنید.',
    tone: 'info',
  },
  [-1]: {
    label: TAPIN_STATUS_LABELS[-1],
    customerMessage: 'اطلاعات ارسال در حال بررسی است.',
    nextStep: 'نتیجهٔ بررسی پستی را پیگیری کنید.',
    tone: 'info',
  },
  0: {
    label: TAPIN_STATUS_LABELS[0],
    customerMessage: 'درخواست ارسال ثبت شده و در صف بررسی قرار دارد.',
    nextStep: 'منتظر تأیید اولیهٔ تاپین بمانید.',
    tone: 'info',
  },
  1: {
    label: TAPIN_STATUS_LABELS[1],
    customerMessage: 'برچسب پستی آماده است و سفارش در حال آماده‌سازی است.',
    nextStep: 'برچسب را دریافت و چاپ کنید.',
    tone: 'info',
  },
  2: {
    label: TAPIN_STATUS_LABELS[2],
    customerMessage: 'مرسوله برای تحویل به شرکت پستی آماده شده است.',
    nextStep: 'بسته را به شرکت پستی تحویل دهید.',
    tone: 'info',
  },
  3: {
    label: TAPIN_STATUS_LABELS[3],
    customerMessage: 'در ثبت مرحلهٔ آماده‌سازی ارسال مشکلی پیش آمده است.',
    nextStep: 'اطلاعات سفارش را با تاپین بررسی کنید.',
    tone: 'error',
  },
  4: {
    label: TAPIN_STATUS_LABELS[4],
    customerMessage: 'هنوز پذیرش مرسوله در مبدأ ثبت نشده است.',
    nextStep: 'پذیرش بسته را با واحد پستی پیگیری کنید.',
    tone: 'warning',
  },
  5: {
    label: TAPIN_STATUS_LABELS[5],
    customerMessage: 'شرکت پستی بسته را تحویل گرفته و مسیر ارسال آغاز شده است.',
    nextStep: 'منتظر ثبت رویداد بعدی در شبکهٔ پستی باشید.',
    tone: 'success',
  },
  6: {
    label: TAPIN_STATUS_LABELS[6],
    customerMessage: 'پذیرش مرسوله در مبدأ انجام نشده و نیاز به پیگیری دارد.',
    nextStep: 'علت عدم پذیرش را از واحد پستی استعلام کنید.',
    tone: 'error',
  },
  7: {
    label: TAPIN_STATUS_LABELS[7],
    customerMessage: 'مرسوله طبق آخرین وضعیت تاپین به گیرنده تحویل شده است.',
    nextStep: 'ارسال تکمیل شده است.',
    tone: 'success',
  },
  8: {
    label: TAPIN_STATUS_LABELS[8],
    customerMessage: 'مرسوله در باجهٔ پستی منتظر مراجعه است.',
    nextStep: 'گیرنده برای دریافت بسته با واحد پستی مقصد هماهنگ کند.',
    tone: 'warning',
  },
  9: {
    label: TAPIN_STATUS_LABELS[9],
    customerMessage: 'تحویل مرسوله در مقصد انجام نشده است.',
    nextStep: 'علت عدم تحویل را از شرکت پستی پیگیری کنید.',
    tone: 'warning',
  },
  10: {
    label: TAPIN_STATUS_LABELS[10],
    customerMessage: 'مرسوله وارد فرایند بازگشت به فرستنده شده است.',
    nextStep: 'وضعیت بازگشت را پیگیری و مشتری را مطلع کنید.',
    tone: 'warning',
  },
  11: {
    label: TAPIN_STATUS_LABELS[11],
    customerMessage: 'مرسوله به فرستنده بازگردانده شده است.',
    nextStep: 'بازگشت بسته را در انبار بررسی و با مشتری هماهنگ کنید.',
    tone: 'error',
  },
  12: {
    label: TAPIN_STATUS_LABELS[12],
    customerMessage: 'گزارش آسیب به مرسوله ثبت شده است.',
    nextStep: 'موضوع را فوراً با شرکت پستی و مشتری پیگیری کنید.',
    tone: 'error',
  },
  13: {
    label: TAPIN_STATUS_LABELS[13],
    customerMessage: 'مرسوله به استان مقصد رسیده و ادامهٔ مسیر را طی می‌کند.',
    nextStep: 'منتظر تحویل به نامه‌رسان و ثبت نتیجهٔ توزیع باشید.',
    tone: 'success',
  },
  14: {
    label: TAPIN_STATUS_LABELS[14],
    customerMessage: 'مرسوله برای توزیع به نامه‌رسان تحویل شده است.',
    nextStep: 'گیرنده در دسترس باشد تا تحویل انجام شود.',
    tone: 'success',
  },
  15: {
    label: TAPIN_STATUS_LABELS[15],
    customerMessage: 'یک بار برای تحویل مرسوله مراجعه شده است.',
    nextStep: 'گیرنده تلفن و پیام‌های پستی را بررسی کند.',
    tone: 'warning',
  },
  16: {
    label: TAPIN_STATUS_LABELS[16],
    customerMessage: 'برای تحویل مرسوله بار دوم مراجعه شده است.',
    nextStep: 'گیرنده برای جلوگیری از برگشت بسته با پست هماهنگ کند.',
    tone: 'warning',
  },
  17: {
    label: TAPIN_STATUS_LABELS[17],
    customerMessage: 'مرسوله در صندوق پستی تحویل شده است.',
    nextStep: 'ارسال تکمیل شده است.',
    tone: 'success',
  },
  18: {
    label: TAPIN_STATUS_LABELS[18],
    customerMessage: 'مغایرت یا کسری در مرسوله گزارش شده است.',
    nextStep: 'موضوع را با شرکت پستی پیگیری کنید.',
    tone: 'error',
  },
  50: {
    label: TAPIN_STATUS_LABELS[50],
    customerMessage: 'مرسوله در مرحلهٔ جمع‌آوری قرار دارد.',
    nextStep: 'منتظر تحویل بسته به شبکهٔ پستی باشید.',
    tone: 'info',
  },
  70: {
    label: TAPIN_STATUS_LABELS[70],
    customerMessage: 'تأیید مالی تاپین ثبت شده است؛ این رویداد به‌تنهایی مسیر بسته را نشان نمی‌دهد.',
    nextStep: 'برای پیگیری مسیر بسته، بارکد رهگیری و رویداد پستی را دنبال کنید.',
    tone: 'info',
  },
  71: {
    label: TAPIN_STATUS_LABELS[71],
    customerMessage: 'تسویهٔ مالی توسط مدیر مالی تاپین ثبت شده است؛ این رویداد به‌تنهایی محل بسته را مشخص نمی‌کند.',
    nextStep: 'برای پیگیری مسیر بسته، بارکد رهگیری و آخرین رویداد پستی را دنبال کنید.',
    tone: 'info',
  },
  72: {
    label: TAPIN_STATUS_LABELS[72],
    customerMessage: 'تسویهٔ مرسوله با شرکت پست ثبت شده است؛ این رویداد محل فعلی بسته را مشخص نمی‌کند.',
    nextStep: 'برای پیگیری مسیر بسته، بارکد رهگیری و آخرین رویداد پستی را دنبال کنید.',
    tone: 'success',
  },
  74: {
    label: TAPIN_STATUS_LABELS[74],
    customerMessage: 'وضعیت فعلی مرسوله مشخص نیست.',
    nextStep: 'جزئیات را در پنل تاپین بررسی کنید.',
    tone: 'neutral',
  },
  80: {
    label: TAPIN_STATUS_LABELS[80],
    customerMessage: 'ثبت مرسوله در تاپین حذف شده است.',
    nextStep: 'در صورت فعال بودن سفارش، ارسال جایگزین را بررسی کنید.',
    tone: 'error',
  },
  81: {
    label: TAPIN_STATUS_LABELS[81],
    customerMessage: 'وضعیت مرسوله نیازمند بررسی است.',
    nextStep: 'وضعیت را در پنل تاپین تعیین تکلیف کنید.',
    tone: 'warning',
  },
  82: {
    label: TAPIN_STATUS_LABELS[82],
    customerMessage: 'پذیرش مرسوله در شبکهٔ پستی ثبت شده است.',
    nextStep: 'منتظر رویداد بعدی حمل باشید.',
    tone: 'success',
  },
  83: {
    label: TAPIN_STATUS_LABELS[83],
    customerMessage: 'بازگشت مرسوله تأیید شده است.',
    nextStep: 'بازگشت بسته را با واحد پستی پیگیری کنید.',
    tone: 'warning',
  },
  100: {
    label: TAPIN_STATUS_LABELS[100],
    customerMessage: 'درخواست ارسال در انتظار پاسخ سرویس پستی است.',
    nextStep: 'بعداً دوباره وضعیت را از تاپین دریافت کنید.',
    tone: 'info',
  },
  101: {
    label: TAPIN_STATUS_LABELS[101],
    customerMessage: 'وضعیت مرسوله در حال به‌روزرسانی است.',
    nextStep: 'پس از تکمیل تغییر، وضعیت را دوباره دریافت کنید.',
    tone: 'info',
  },
  102: {
    label: TAPIN_STATUS_LABELS[102],
    customerMessage: 'مرسوله به فرستنده بازگردانده شده است.',
    nextStep: 'دریافت بسته را ثبت و برای ادامه با مشتری هماهنگ کنید.',
    tone: 'error',
  },
  103: {
    label: TAPIN_STATUS_LABELS[103],
    customerMessage: 'اطلاعات مرسوله پیش‌ثبت شده است.',
    nextStep: 'ثبت نهایی و صدور برچسب را پیگیری کنید.',
    tone: 'info',
  },
};

export function tapinStatusPresentation(status: number): TapinStatusPresentation {
  return TAPIN_STATUS_PRESENTATIONS[status] ?? {
    ...DEFAULT_PRESENTATION,
    label: 'وضعیت نامشخص',
  };
}

export function tapinStatusAdvancesToShipment(status: number): boolean {
  return [5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 82, 83, 102].includes(status);
}

export function tapinStatusMeansDelivered(status: number): boolean {
  return status === 7 || status === 17;
}
