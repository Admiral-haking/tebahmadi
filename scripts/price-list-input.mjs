const TAPIN_CATEGORY_ID = '919d814a-5996-479f-8215-fa4395e17300';

/**
 * Amounts in the supplier message are expressed in thousand Toman.
 * The storefront stores and displays whole Toman amounts.
 */
export function toTomanAmount(thousandToman) {
  if (!Number.isSafeInteger(thousandToman) || thousandToman <= 0) {
    throw new Error(`قیمت باید یک عدد صحیح مثبت برحسب هزار تومان باشد: ${thousandToman}`);
  }
  return thousandToman * 1_000;
}

const skinHair = {
  categoryPath: 'skin-hair-care',
  categoryName: 'مراقبت پوست و مو',
  typeName: 'مراقبت پوست و مو',
};

const naturalOil = {
  categoryPath: 'natural-oils',
  categoryName: 'روغن‌های طبیعی',
  typeName: 'روغن‌های گیاهی مراقبت بدن',
};

const bodyCare = {
  categoryPath: 'body-care',
  categoryName: 'بهداشت و مراقبت بدن',
  typeName: 'بهداشت و مراقبت طبیعی بدن',
};

const supplement = {
  categoryPath: 'herbal-supplements',
  categoryName: 'مکمل‌های گیاهی',
  typeName: 'مکمل‌های گیاهی',
};

const product = (entry) => ({
  tapinCategoryId: TAPIN_CATEGORY_ID,
  ...entry,
});

/**
 * Explicit mappings prevent similarly named products or capsule package sizes
 * from being matched to the wrong database variant.
 */
export const priceListInput = {
  shippingAmountThousandToman: 179,
  products: [
    product({ key: 'shampoo', title: 'شامپو', amountThousandToman: 497, existingSlug: 'herbal-shampoo-40-plants', existingSku: 'TA-HERBAL-SHAMPOO-40-PLANTS', tapinProductId: 27265, weightGrams: 300, ...skinHair }),
    product({ key: 'hair-oil', title: 'روغن مو', amountThousandToman: 579, existingSlug: 'hair-strengthening-oil-40-plants', existingSku: 'TA-HAIR-STRENGTHENING-OIL-40-PLANTS', tapinProductId: 27286, weightGrams: 73, ...skinHair }),
    product({ key: 'argan-oil', title: 'روغن آرگان', amountThousandToman: 595, existingSlug: 'queen-of-spain-argan-oil', existingSku: 'TA-QUEEN-OF-SPAIN-ARGAN-OIL', tapinProductId: 27290, weightGrams: 75, ...skinHair }),
    product({ key: 'gisoo', title: 'گیسو', amountThousandToman: 595, existingSlug: 'gisoo-hair-supermix', existingSku: 'TA-GISOO-HAIR-SUPERMIX', tapinProductId: 27272, weightGrams: 77, ...skinHair }),

    product({ key: 'anti-spot-cream', title: 'کرم ضدلک', amountThousandToman: 635, slug: 'anti-spot-cream', sku: 'TA-ANTI-SPOT-CREAM', tapinProductId: 27282, weightGrams: 75, ...skinHair }),
    product({ key: 'botox-cream', title: 'کرم بوتاکس', amountThousandToman: 635, slug: 'botox-cream', sku: 'TA-BOTOX-CREAM', tapinProductId: 27280, weightGrams: 75, ...skinHair }),
    product({ key: 'hydrating-cream', title: 'کرم آبرسان', amountThousandToman: 635, slug: 'hydrating-cream', sku: 'TA-HYDRATING-CREAM', tapinProductId: 27281, weightGrams: 75, ...skinHair }),
    product({ key: 'sunscreen', title: 'ضدآفتاب', amountThousandToman: 897, slug: 'sunscreen', sku: 'TA-SUNSCREEN', tapinProductId: 27279, weightGrams: 60, ...skinHair }),
    product({ key: 'wheat-germ-cream', title: 'کرم جوانه گندم', amountThousandToman: 547, slug: 'wheat-germ-cream', sku: 'TA-WHEAT-GERM-CREAM', tapinProductId: 27283, weightGrams: 75, ...skinHair }),
    product({ key: 'tint', title: 'تینت', amountThousandToman: 375, slug: 'tint', sku: 'TA-TINT', tapinProductId: 27275, weightGrams: 30, ...skinHair }),
    product({ key: 'brow-lift-gel', title: 'ژل لیفت ابرو', amountThousandToman: 497, slug: 'brow-lift-gel', sku: 'TA-BROW-LIFT-GEL', tapinProductId: 27267, weightGrams: 36, ...skinHair }),

    product({ key: 'brow-lash-15-maghz', title: 'معجون تقویت ابرو و مژه ۱۵ مغز', amountThousandToman: 675, existingSlug: 'pro-vitamin-15-brow-lash', existingSku: 'TA-PRO-VITAMIN-15-BROW-LASH', tapinProductId: 27266, weightGrams: 46, ...skinHair }),
    product({ key: 'nail-mix', title: 'میکس تقویت ناخن', amountThousandToman: 675, existingSlug: 'nail-strengthening-mix', existingSku: 'TA-NAIL-STRENGTHENING-MIX', tapinProductId: 27271, weightGrams: 51, ...skinHair }),

    product({ key: 'slimming-oil', title: 'روغن لاغری', amountThousandToman: 535, existingSlug: 'slimming-oil', existingSku: 'TA-SLIMMING-OIL', tapinProductId: 27274, weightGrams: 73, ...naturalOil }),
    product({ key: 'quince-seed-oil', title: 'روغن دانه به', amountThousandToman: 579, existingSlug: 'quince-seed-oil', existingSku: 'TA-QUINCE-SEED-OIL', tapinProductId: 27269, weightGrams: 78, ...naturalOil }),
    product({ key: 'unwanted-hair-oil', title: 'روغن رفع موهای زائد', amountThousandToman: 575, existingSlug: 'unwanted-hair-oil', existingSku: 'TA-UNWANTED-HAIR-OIL', tapinProductId: 27287, weightGrams: 75, ...naturalOil }),
    product({ key: 'massage-oil', title: 'روغن ماساژ', amountThousandToman: 535, slug: 'massage-oil', sku: 'TA-MASSAGE-OIL', tapinProductId: 27268, weightGrams: 72, ...naturalOil }),
    product({ key: 'coconut-oil', title: 'روغن نارگیل', amountThousandToman: 397, slug: 'coconut-oil', sku: 'TA-COCONUT-OIL', tapinProductId: 27273, weightGrams: 72, ...naturalOil }),
    product({ key: 'pumpkin-seed-oil-60ml', title: 'روغن تخم کدو ۶۰ میل', amountThousandToman: 549, slug: 'pumpkin-seed-oil-60ml', sku: 'TA-PUMPKIN-SEED-OIL-60ML', tapinProductId: 27291, weightGrams: 75, volumeMl: 60, ...naturalOil }),
    product({ key: 'pumpkin-seed-oil-250ml', title: 'روغن تخم کدو ۲۵۰ میل', amountThousandToman: 1_600, slug: 'pumpkin-seed-oil-250ml', sku: 'TA-PUMPKIN-SEED-OIL-250ML', tapinProductId: 27289, weightGrams: 269, volumeMl: 250, ...naturalOil }),

    product({ key: 'deodorant-powder', title: 'پودر عرقگیر', amountThousandToman: 397, existingSlug: 'tab-ahmadi-deodorant-powder', existingSku: 'TA-DEODORANT-POWDER-20G', weightGrams: 20, ...bodyCare }),
    product({ key: 'men-delay-capsules-10', title: 'کپسول زودانزالی آقایان ۱۰ عددی', amountThousandToman: 897, existingSlug: 'men-delay-herbal-capsules', existingSku: 'TA-MEN-DELAY-HERBAL-CAPSULES-10', tapinProductId: 27292, weightGrams: 20, count: 10, ...supplement }),
    product({ key: 'men-delay-capsules-3', title: 'کپسول زودانزالی آقایان ۳ عددی', amountThousandToman: 390, existingSlug: 'men-delay-herbal-capsules', existingSku: 'TA-MEN-DELAY-HERBAL-CAPSULES', tapinProductId: 27293, weightGrams: 10, count: 3, ...supplement }),
  ],
};

export function buildPriceListUpdates(input) {
  if (!input || !Array.isArray(input.products)) {
    throw new Error('فهرست قیمت کالاها معتبر نیست.');
  }

  const updates = input.products.map((item) => {
    if (!item?.title || !item?.key || !item?.amountThousandToman) {
      throw new Error('هر ردیف قیمت باید کلید، عنوان و مبلغ داشته باشد.');
    }
    if (!item.existingSku && (!item.slug || !item.sku)) {
      throw new Error(`برای کالای جدید ${item.key} باید slug و SKU مشخص باشد.`);
    }
    return { ...item, amountToman: toTomanAmount(item.amountThousandToman) };
  });

  const bySku = Object.create(null);
  const bySlug = Object.create(null);
  for (const item of updates) {
    const sku = item.existingSku ?? item.sku;
    if (bySku[sku]) throw new Error(`SKU تکراری در فهرست قیمت: ${sku}`);
    bySku[sku] = item;
    const slug = item.existingSlug ?? item.slug;
    if (!bySlug[slug]) bySlug[slug] = item;
  }

  return {
    products: updates,
    bySku,
    bySlug,
    shippingAmountToman: toTomanAmount(input.shippingAmountThousandToman),
  };
}
