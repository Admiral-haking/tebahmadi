import type { Definition, Rule } from "./definition";
import { blank, newRule } from "./templates";

export const yaldaSaleItems = [
  { id: "sale-shampoo", sku: "TA-HERBAL-SHAMPOO-40-PLANTS", name: "شامپو", price: 435_000 },
  { id: "sale-hair-oil", sku: "TA-HAIR-STRENGTHENING-OIL-40-PLANTS", name: "روغن مو", price: 535_000 },
  { id: "sale-argan", sku: "TA-QUEEN-OF-SPAIN-ARGAN-OIL", name: "روغن آرگان", price: 535_000 },
  { id: "sale-gisoo", sku: "TA-GISOO-HAIR-SUPERMIX", name: "گیسو", price: 535_000 },
  { id: "sale-anti-spot", sku: "TA-ANTI-SPOT-CREAM", name: "کرم ضدلک", price: 545_000 },
  { id: "sale-botox", sku: "TA-BOTOX-CREAM", name: "کرم بوتاکس", price: 545_000 },
  { id: "sale-moisturizer", sku: "TA-HYDRATING-CREAM", name: "کرم آبرسان", price: 545_000 },
  { id: "sale-sunscreen", sku: "TA-SUNSCREEN", name: "ضدآفتاب", price: 797_000 },
  { id: "sale-wheat-germ", sku: "TA-WHEAT-GERM-CREAM", name: "کرم جوانه گندم", price: 497_000 },
  { id: "sale-tint", sku: "TA-TINT", name: "تینت", price: 335_000 },
  { id: "sale-brow-lift", sku: "TA-BROW-LIFT-GEL", name: "ژل لیفت ابرو", price: 435_000 },
  { id: "sale-brow-lash", sku: "TA-PRO-VITAMIN-15-BROW-LASH", name: "معجون تقویت ابرو و مژه ۱۵ مغز", price: 595_000 },
  { id: "sale-nail-mix", sku: "TA-NAIL-STRENGTHENING-MIX", name: "میکس تقویت ناخن", price: 575_000 },
  { id: "sale-slimming-oil", sku: "TA-SLIMMING-OIL", name: "روغن لاغری", price: 497_000 },
  { id: "sale-quince-oil", sku: "TA-QUINCE-SEED-OIL", name: "روغن دانه به", price: 497_000 },
  { id: "sale-unwanted-hair-oil", sku: "TA-UNWANTED-HAIR-OIL", name: "روغن رفع موهای زائد", price: 497_000 },
  { id: "sale-massage-oil", sku: "TA-MASSAGE-OIL", name: "روغن ماساژ", price: 497_000 },
  { id: "sale-coconut-oil", sku: "TA-COCONUT-OIL", name: "روغن نارگیل", price: 367_000 },
  { id: "sale-pumpkin-60", sku: "TA-PUMPKIN-SEED-OIL-60ML", name: "روغن تخم کدو ۶۰ میل", price: 497_000 },
  { id: "sale-mascara", sku: "TA-NOOR-MAH-HERBAL-MASCARA", name: "ریمل تقویت‌کننده", price: 659_000 },
  { id: "sale-deodorant", sku: "TA-DEODORANT-POWDER-20G", name: "پودر عرقگیر", price: 337_000 },
] as const;

function condition(op: Rule["conditions"][number]["op"], value: number): Rule["conditions"][number] {
  return { field: "subtotal", math: "identity", operand: 0, op, value };
}

function giftRule(id: string, title: string, sku = "", description = "") {
  return { ...newRule(id), title, description, action: "gift" as const, sku };
}

function choiceGroup(id: string, title: string, minimum: number, rules: Rule[], conditions: Rule["conditions"]) {
  return {
    id,
    title,
    policy: "choice" as const,
    limit: minimum,
    minSelections: minimum,
    lock: true,
    rules: rules.map(rule => ({ ...rule, conditions: structuredClone(conditions) })),
  };
}

export function buildYaldaSaleDraft(): Definition {
  const prices = yaldaSaleItems.map(({ id, sku, name, price }) => ({ id, sku, name, price }));
  return {
    ...structuredClone(blank),
    slug: "yalda-sale",
    title: "فروش ویژه یلدای طب احمدی",
    headline: "قیمت جشنواره روی کالاهای منتخب؛ مبلغ نهایی در سبد خرید بررسی می‌شود.",
    homeBanner: false,
    bannerLabel: "مشاهده قیمت‌های یلدایی",
    start: null,
    end: null,
    prices,
    featuredSkus: prices.slice(0, 12).map(item => item.sku),
    information: {
      terms: [
        "مبلغ‌ها به تومان است و قیمت جشنواره پس از فعال‌سازی، در فهرست کالا و سبد خرید نشان داده می‌شود.",
        "مراقبت مو: شامپو ۴۳۵٬۰۰۰، روغن مو ۵۳۵٬۰۰۰، روغن آرگان ۵۳۵٬۰۰۰ و گیسو ۵۳۵٬۰۰۰ تومان.",
        "پوست: ضدلک، بوتاکس و آبرسان هرکدام ۵۴۵٬۰۰۰؛ ضدآفتاب ۷۹۷٬۰۰۰؛ جوانه گندم ۴۹۷٬۰۰۰ تومان.",
        "تینت ۳۳۵٬۰۰۰ و ژل لیفت ابرو ۴۳۵٬۰۰۰ تومان.",
        "ابرو و ناخن: معجون ۱۵ مغز ۵۹۵٬۰۰۰ و میکس تقویت ناخن ۵۷۵٬۰۰۰ تومان.",
        "روغن‌های لاغری، دانه به، رفع موهای زائد، ماساژ و تخم کدو ۶۰ میل هرکدام ۴۹۷٬۰۰۰ تومان.",
        "روغن نارگیل ۳۶۷٬۰۰۰، ریمل تقویت‌کننده ۶۵۹٬۰۰۰ و پودر عرقگیر ۳۳۷٬۰۰۰ تومان.",
        "روغن تخم کدو ۲۵۰ میل: ۱٬۶۰۰٬۰۰۰؛ کپسول ۱۰ عددی: ۸۹۷٬۰۰۰؛ کپسول ۳ عددی: ۳۹۰٬۰۰۰ تومان؛ این سه مورد بدون تخفیف هستند.",
        "مداد سرمه در کاتالوگ فعلی SKU فعال ندارد و به محصول دیگری نگاشت نشده است.",
        "قیمت‌های جشنواره تا تعیین و ثبت بازهٔ معتبر، بودجه و تأیید مدیر فعال نمی‌شوند.",
      ],
      faq: [
        { question: "قیمت جشنواره چه زمانی اعمال می‌شود؟", answer: "پس از ثبت بازهٔ زمانی و بودجه و فعال‌سازی نسخهٔ مالی، قیمت نهایی همان قیمت نمایش‌داده‌شده در سبد خواهد بود." },
        { question: "هدیه را مهمان هم می‌تواند انتخاب کند؟", answer: "بله. پس از تکمیل اطلاعات ارسال، هدیه‌های در دسترس در سبد نشان داده می‌شوند و مهمان یا عضو می‌تواند گزینهٔ لازم را انتخاب کند. انتخاب نهایی هنگام ثبت سفارش دوباره بررسی می‌شود." },
      ],
    },
    groups: [],
    scenarios: [],
  };
}

export function buildYaldaRewardDraft(): Definition {
  const oneGiftOptions = Array.from({ length: 4 }, (_, index) =>
    giftRule(`choice-four-${index + 1}`, `هدیه انتخابی ${index + 1}`, "",
      "SKU یک محصول مجاز را وارد کنید تا مشتری از فهرست موجود انتخاب کند."));
  const twoGiftOptions = Array.from({ length: 6 }, (_, index) =>
    giftRule(`choice-six-${index + 1}`, `هدیه انتخابی ${index + 1}`, "",
      "SKU یک محصول مجاز را وارد کنید؛ مشتری دو گزینه از فهرست دارای موجودی برمی‌گزیند."));
  return {
    ...structuredClone(blank),
    slug: "yalda-rewards",
    title: "هدیه‌ها و ارسال یلدایی طب احمدی",
    headline: "هدیه‌ها و مزایای سبد بر پایه مبلغ خرید، انتخاب هدیه و موجودی بررسی می‌شوند.",
    start: null,
    end: null,
    prices: [],
    freight: null,
    homeBanner: false,
    groups: [
      {
        id: "every-order-gifts",
        title: "هدیه همراه هر سفارش",
        policy: "cumulative",
        limit: 2,
        lock: false,
        rules: [
          giftRule("pomegranate-lipstick", "گیفت رژ قرمز اناری"),
          giftRule("pomegranate-blush", "گیفت رژگونه قرمز اناری"),
        ],
      },
      {
        id: "tint-over-two-five",
        title: "تینت هدیه برای خرید بیش از دو میلیون و پانصد هزار تومان",
        policy: "cumulative",
        limit: 1,
        lock: false,
        rules: [{
          ...giftRule("tint-gift", "تینت هدیه", "TA-TINT", "برای مبلغ کالای سبد بیشتر از ۲٬۵۰۰٬۰۰۰ تومان."),
          conditions: [condition("gt", 2_500_000)],
        }],
      },
      {
        id: "free-shipping-over-three",
        title: "ارسال رایگان برای خرید بیش از سه میلیون تومان",
        policy: "cumulative",
        limit: 1,
        lock: false,
        rules: [{
          ...newRule("free-shipping"),
          title: "ارسال کاملاً رایگان",
          description: "پس از عبور مبلغ کالای سبد از ۳٬۰۰۰٬۰۰۰ تومان، کل کرایهٔ ثبت‌شدهٔ سفارش پوشش داده می‌شود.",
          action: "shipping",
          amount: Number.MAX_SAFE_INTEGER,
          conditions: [condition("gt", 3_000_000)],
        }],
      },
      choiceGroup("choice-over-four", "یک هدیه به انتخاب شما · بیش از چهار میلیون تومان", 1, oneGiftOptions,
        [condition("gt", 4_000_000), condition("lte", 6_000_000)]),
      choiceGroup("choice-over-six", "دو هدیه به انتخاب شما · بیش از شش میلیون تومان", 2, twoGiftOptions,
        [condition("gt", 6_000_000)]),
    ],
    information: {
      terms: [
        "مبلغ آستانه بر پایه جمع کالا پس از قیمت جشنواره و کد تخفیف، پیش از هزینهٔ ارسال سنجیده می‌شود.",
        "با هر سفارش: یک گیفت رژ و یک گیفت رژگونهٔ قرمز اناری؛ ثبت SKU، بهای تأمین و موجودی این دو هدیه الزامی است.",
        "بیش از ۲٬۵۰۰٬۰۰۰ تومان: یک تینت هدیه، در صورت موجودی.",
        "بیش از ۳٬۰۰۰٬۰۰۰ تومان: هزینهٔ ارسال ثبت‌شده در سفارش رایگان می‌شود.",
        "بیش از ۴٬۰۰۰٬۰۰۰ تا ۶٬۰۰۰٬۰۰۰ تومان: یک محصول از فهرست هدیه‌های مجاز به انتخاب مشتری.",
        "بیش از ۶٬۰۰۰٬۰۰۰ تومان: دو محصول از فهرست هدیه‌های مجاز به انتخاب مشتری؛ این سطح جای سطح یک‌هدیه‌ای را می‌گیرد.",
        "هدیه‌های انتخابی فقط از گزینه‌های دارای SKU، موجودی و بهای تأمین ثبت‌شده در سامانه انتخاب می‌شوند.",
      ],
      faq: [
        { question: "چطور هدیه‌ام را انتخاب کنم؟", answer: "پس از فعال‌سازی جشنواره، سبد خرید گزینه‌های واجد شرایط و دارای موجودی را نمایش می‌دهد. برای دریافت هدیهٔ انتخابی، تعداد لازم را انتخاب و تأیید کنید." },
      ],
    },
    scenarios: [],
  };
}

/** One pool keeps public price, gift, shipping and choice thresholds in sync. */
export function buildYaldaCompleteDraft(): Definition {
  const sale = buildYaldaSaleDraft();
  const rewards = buildYaldaRewardDraft();
  return {
    ...sale,
    slug: "yalda-festival",
    title: "جشنواره یلدای طب احمدی | تخفیف، هدیه و ارسال رایگان",
    headline: "قیمت یلدایی محصولات منتخب، هدیه برای هر خرید و مزایای بیشتر با افزایش مبلغ سبد.",
    homeBanner: true,
    bannerLabel: "مشاهده جشنواره و هدایا",
    groups: rewards.groups,
    information: {
      terms: [...(sale.information?.terms ?? []), ...(rewards.information?.terms ?? [])],
      faq: [...(sale.information?.faq ?? []), ...(rewards.information?.faq ?? []),
        { question: "برای انتخاب هدیه باید وارد حساب شوم؟", answer: "خیر. مهمان هم می‌تواند پس از واردکردن شماره و مشخصات ارسال، هدیهٔ واجد شرایط را در سبد انتخاب کند. موجودی و شرایط نهایی پیش از ثبت سفارش بررسی می‌شوند." }],
    },
  };
}
