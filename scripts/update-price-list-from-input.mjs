import fs from 'node:fs';
import mongoose from 'mongoose';

import { buildPriceListUpdates, priceListInput } from './price-list-input.mjs';

const allowProduction = process.argv.includes('--allow-production');
const applyChanges = process.argv.includes('--apply');

function loadEnvFile(path) {
  if (!fs.existsSync(path)) return;
  for (const line of fs.readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

function normalizeText(value) {
  return String(value ?? '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200f\u200e]/g, '')
    .replace(/[\s\-‐‑–—_]+/g, '')
    .trim()
    .toLowerCase();
}

function findVariant(product, item) {
  const sku = item.existingSku ?? item.sku;
  return (product?.variants ?? []).find((variant) => variant?.sku === sku) ?? null;
}

function findProductForItem(item, products) {
  const slug = item.existingSlug ?? item.slug;
  const sku = item.existingSku ?? item.sku;
  const exact = products.filter((candidate) =>
    candidate?.slug === slug || (candidate?.variants ?? []).some((variant) => variant?.sku === sku),
  );

  if (exact.length > 1) {
    throw new Error(`برای ${item.key} چند رکورد محصول مطابق پیدا شد.`);
  }
  if (exact.length === 1) {
    const variant = findVariant(exact[0], item);
    if (!variant) {
      throw new Error(`محصول ${slug} وجود دارد اما SKU ${sku} در آن پیدا نشد.`);
    }
    return exact[0];
  }

  if (item.tapinProductId) {
    const tapinMatches = products.filter((candidate) =>
      (candidate?.variants ?? []).some((variant) => variant?.tapinProductId === item.tapinProductId),
    );
    if (tapinMatches.length > 1) {
      throw new Error(`شناسه تاپین ${item.tapinProductId} به چند محصول متصل است.`);
    }
    if (tapinMatches.length === 1) {
      throw new Error(`شناسه تاپین ${item.tapinProductId} قبلاً برای محصول دیگری استفاده شده است؛ تطبیق دستی لازم است.`);
    }
  }

  return null;
}

function attributeValuesFor(item) {
  const values = [];
  if (item.weightGrams) values.push({ key: 'weightGrams', value: item.weightGrams });
  if (item.volumeMl) values.push({ key: 'volumeMl', value: item.volumeMl });
  if (item.count) values.push({ key: 'count', value: item.count });
  return values;
}

function buildDraftProduct(item, type, category, now) {
  const sku = item.sku;
  const attrs = {
    catalogDataStatus: 'incomplete',
    missingRequiredFields: ['description', 'ingredients', 'usage'],
    safetyReviewRequired: false,
    dataSource: 'supplier-price-list-2026-12-05+tapin-catalog',
    priceListTitle: item.title,
    priceListAmountToman: item.amountToman,
    priceListUpdatedAt: now,
    weightGrams: item.weightGrams,
    ...(item.volumeMl ? { volumeMl: item.volumeMl } : {}),
    ...(item.count ? { count: item.count } : {}),
  };

  return {
    _id: new mongoose.Types.ObjectId(),
    productTypeId: type._id,
    typeVersion: type.version ?? 1,
    title: item.title,
    slug: item.slug,
    brand: 'طب احمدی',
    description: undefined,
    attributeValues: [],
    attrs,
    variants: [
      {
        _id: new mongoose.Types.ObjectId(),
        sku,
        attributeValues: attributeValuesFor(item),
        price: { model: 'fixed', amount: item.amountToman, unitOfMeasure: 'unit' },
        inventory: { trackingUnit: 'unit', quantity: 0, lowStockThreshold: 0, frozen: true },
        active: false,
        ...(item.tapinProductId ? { tapinProductId: item.tapinProductId } : {}),
        ...(item.tapinCategoryId ? { tapinCategoryId: item.tapinCategoryId } : {}),
        createdAt: now,
        updatedAt: now,
      },
    ],
    categories: [category._id],
    searchableText: `${item.title} ${item.key}`,
    seoTitle: `${item.title} | پیش‌نویس طب احمدی`,
    seoDescription: `پیش‌نویس ${item.title}؛ توضیحات، ترکیبات و روش مصرف باید توسط ادمین تکمیل شود.`,
    status: 'draft',
    showInCart: false,
    createdAt: now,
    updatedAt: now,
  };
}

function describeTarget(item, product) {
  if (!product) return `${item.key} | جدید | ایجاد پیش‌نویس غیرفعال`;
  const variant = findVariant(product, item);
  return `${item.key} | موجود | ${product.slug} | ${variant?.sku ?? 'SKU نامشخص'} | قیمت ${item.amountToman}`;
}

async function main() {
  loadEnvFile('.env.local');
  if (process.env.NODE_ENV === 'production' && !allowProduction) {
    throw new Error('برای اجرای این migration در production باید --allow-production را صریحاً وارد کنید.');
  }
  if (!applyChanges) {
    console.log('حالت dry-run فعال است؛ برای ذخیره تغییرات از --apply استفاده کنید.');
  }

  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI تنظیم نشده است.');

  const updates = buildPriceListUpdates(priceListInput);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
    connectTimeoutMS: 10_000,
    socketTimeoutMS: 30_000,
  });

  try {
    const db = mongoose.connection.db;
    const products = db.collection('products');
    const categories = db.collection('categories');
    const productTypes = db.collection('producttypes');
    const transports = db.collection('transport_carriers');
    const now = new Date();
    const slugs = updates.products.map((item) => item.existingSlug ?? item.slug);
    const skus = updates.products.map((item) => item.existingSku ?? item.sku);
    const tapinIds = updates.products.filter((item) => item.tapinProductId).map((item) => item.tapinProductId);

    const existingProducts = await products.find(
      {
        $or: [
          { slug: { $in: slugs } },
          { 'variants.sku': { $in: skus } },
          { 'variants.tapinProductId': { $in: tapinIds } },
        ],
      },
      { projection: { slug: 1, title: 1, status: 1, showInCart: 1, attrs: 1, variants: 1 } },
    ).limit(100).maxTimeMS(10_000).toArray();

    const targets = updates.products.map((item) => ({ item, product: findProductForItem(item, existingProducts) }));
    const createdTargets = targets.filter((target) => !target.product);
    const existingTargets = targets.filter((target) => target.product);
    console.log(`پیش‌بررسی فهرست قیمت: ${existingTargets.length} مورد موجود، ${createdTargets.length} مورد جدید، هزینه ارسال ${updates.shippingAmountToman} تومان.`);
    for (const target of targets) console.log(describeTarget(target.item, target.product));

    const transportRows = await transports.find({ name: 'پست پیشتاز', isActive: true }, { projection: { name: 1, isActive: 1, pricingRows: 1 } }).limit(5).toArray();
    if (transportRows.length !== 1) {
      throw new Error(`برای «پست پیشتاز» باید دقیقاً یک روش فعال پیدا شود؛ تعداد فعلی ${transportRows.length} است.`);
    }
    const transport = transportRows[0];
    if (!Array.isArray(transport.pricingRows) || transport.pricingRows.length !== 1 || transport.pricingRows[0]?.destRegion) {
      throw new Error('روش ارسال پست پیشتاز بیش از یک ردیف یا مقصد اختصاصی دارد؛ هزینه ارسال بدون بررسی دستی تغییر نمی‌کند.');
    }
    console.log(`پست پیشتاز | هزینه پایه فعلی ${transport.pricingRows[0].basePrice} | هزینه جدید ${updates.shippingAmountToman}`);

    if (!applyChanges) return;

    const typeCache = new Map();
    const categoryCache = new Map();
    for (const target of targets) {
      const { item, product } = target;
      const slug = item.existingSlug ?? item.slug;
      const sku = item.existingSku ?? item.sku;

      if (product) {
        const set = {
          [`variants.$[target].price.amount`]: item.amountToman,
          [`variants.$[target].updatedAt`]: now,
          'attrs.priceListSource': 'supplier-price-list-2026-12-05',
          'attrs.priceListUpdatedAt': now,
          'attrs.priceListAmountToman': item.amountToman,
        };
        if (item.tapinProductId) {
          set['variants.$[target].tapinProductId'] = item.tapinProductId;
          set['variants.$[target].tapinCategoryId'] = item.tapinCategoryId;
        }
        const result = await products.updateOne(
          { _id: product._id, 'variants.sku': sku },
          { $set: set },
          { arrayFilters: [{ 'target.sku': sku }] },
        );
        if (result.matchedCount !== 1) {
          throw new Error(`قیمت ${slug}/${sku} به‌روزرسانی نشد.`);
        }
        continue;
      }

      let type = typeCache.get(item.typeName);
      if (!type) {
        type = await productTypes.findOne({ name: item.typeName }, { projection: { _id: 1, version: 1 } });
        if (!type) throw new Error(`نوع محصول ${item.typeName} پیدا نشد.`);
        typeCache.set(item.typeName, type);
      }
      let category = categoryCache.get(item.categoryPath);
      if (!category) {
        category = await categories.findOne({ path: item.categoryPath }, { projection: { _id: 1, productTypeId: 1, isActive: 1 } });
        if (!category) throw new Error(`دسته ${item.categoryPath} پیدا نشد.`);
        if (String(category.productTypeId) !== String(type._id)) {
          throw new Error(`نوع محصول دسته ${item.categoryPath} با ${item.typeName} همخوان نیست.`);
        }
        categoryCache.set(item.categoryPath, category);
      }

      const document = buildDraftProduct(item, type, category, now);
      const result = await products.insertOne(document);
      if (!result.acknowledged) throw new Error(`پیش‌نویس ${item.slug} ساخته نشد.`);
    }

    const shippingResult = await transports.updateOne(
      { _id: transport._id, 'pricingRows.0': { $exists: true } },
      { $set: { 'pricingRows.0.basePrice': updates.shippingAmountToman, updatedAt: now } },
    );
    if (shippingResult.matchedCount !== 1) {
      throw new Error('هزینه پایه ارسال به‌روزرسانی نشد.');
    }
    console.log(`اعمال کامل شد: ${existingTargets.length} قیمت موجود، ${createdTargets.length} پیش‌نویس جدید، هزینه ارسال پایه ${updates.shippingAmountToman} تومان.`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exitCode = 1;
});
