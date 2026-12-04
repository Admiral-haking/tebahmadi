import fs from 'node:fs';
import mongoose from 'mongoose';

import { naturalCatalogInput } from './natural-catalog-input.mjs';
import { getNaturalVariantDefinitions } from './natural-product-readiness.mjs';
import { findTapinMatches, mergeVariantAttributes } from './tapin-catalog-reconciliation.mjs';

const allowProduction = process.argv.includes('--allow-production');
const dryRun = process.argv.includes('--dry-run') || !process.argv.includes('--apply');
const PAGE_SIZE = 20;

function loadEnvFile(path) {
  if (!fs.existsSync(path)) return;
  for (const line of fs.readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

function asPlainObject(value) {
  if (!value || typeof value !== 'object') return {};
  if (value instanceof Map) return Object.fromEntries(value.entries());
  return { ...value };
}

function attributeValue(attributes, key) {
  if (!Array.isArray(attributes)) return undefined;
  return attributes.find((attribute) => attribute?.key === key)?.value;
}

function hasPositiveMeasurement(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function measurementStatus(item, variantAttributes, attrs) {
  const keys = Array.isArray(item.measurementKeys) ? item.measurementKeys : [];
  const complete = keys.length === 0 || keys.some((key) =>
    hasPositiveMeasurement(attributeValue(variantAttributes, key)) || hasPositiveMeasurement(attrs[key]),
  );
  return {
    complete,
    missing: complete ? [] : [keys.join(' or ')],
  };
}

async function tapinRequest(path, body) {
  const token = process.env.TAPIN_WEBSERVICE_TOKEN?.trim() || process.env.TAPIN_TOKEN?.trim();
  const shopId = process.env.TAPIN_SHOP_ID?.trim();
  const baseUrl = (
    process.env.TAPIN_API_BASE_URL?.trim() ||
    process.env.TAPIN_BASE_URL?.trim() ||
    'https://api.tapin.ir/api/v2/public'
  ).replace(/\/+$/, '');
  if (!token || !shopId) throw new Error('تنظیمات تاپین کامل نیست.');

  const response = await fetch(`${baseUrl}/${path.replace(/^\/+/, '')}/`, {
    method: 'POST',
    headers: {
      Authorization: token,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ shop_id: shopId, ...body }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.returns?.status !== 200) {
    throw new Error(data?.returns?.message || `پاسخ ناموفق تاپین (${response.status})`);
  }
  return data.entries;
}

async function loadTapinProducts() {
  const products = [];
  for (let page = 1; page <= 100; page += 1) {
    const result = await tapinRequest('product/list', { page, count: PAGE_SIZE });
    const rows = Array.isArray(result?.list) ? result.list : [];
    products.push(...rows);
    if (rows.length < PAGE_SIZE || products.length >= Number(result?.total_count ?? products.length)) {
      return products;
    }
  }
  throw new Error('تعداد صفحات کاتالوگ تاپین از حد مجاز بیشتر شد.');
}

async function loadTapinCategories() {
  const result = await tapinRequest('product/category/list', { page: 1, count: PAGE_SIZE });
  return Array.isArray(result?.list) ? result.list : [];
}

function locateProduct(products, item) {
  const bySlug = products.find((product) => product.slug === item.slug);
  if (bySlug) return bySlug;
  const matches = products.filter((product) =>
    Array.isArray(product.variants) && product.variants.some((variant) => variant?.sku === item.sku),
  );
  return matches.length === 1 ? matches[0] : null;
}

function attributeValuesToObject(attributeValues) {
  return Object.fromEntries(
    (Array.isArray(attributeValues) ? attributeValues : [])
      .filter((attribute) => attribute?.key)
      .map((attribute) => [attribute.key, attribute.value]),
  );
}

function remoteWeight(remote) {
  const weight = Number(remote?.weight);
  return Number.isFinite(weight) && weight > 0 ? Math.round(weight) : null;
}

function buildUpdate(item, product, tapinProducts, shopId, now) {
  const currentAttrs = asPlainObject(product.attrs);
  const definitions = getNaturalVariantDefinitions(item);
  const variantsBySku = new Map((product.variants ?? []).map((variant) => [variant?.sku, variant]));
  const missingLocalVariants = definitions
    .filter((definition) => !variantsBySku.has(definition.sku))
    .map((definition) => definition.sku);
  if (missingLocalVariants.length > 0) {
    return {
      action: 'local-variant-missing',
      missingLocalVariants,
      variantReports: [],
    };
  }

  const variantPlans = definitions.map((definition) => {
    const currentVariant = variantsBySku.get(definition.sku);
    const sourceTitle = definition.title ?? item.title;
    const matches = findTapinMatches({ ...item, title: sourceTitle }, tapinProducts);
    const remote = matches.length === 1 && remoteWeight(matches[0]) !== null ? matches[0] : null;
    const localDefinitionAttributes = attributeValuesToObject(definition.attributeValues);
    const variantAttributes = mergeVariantAttributes(currentVariant.attributeValues, localDefinitionAttributes);
    if (remote) {
      variantAttributes.splice(0, variantAttributes.length, ...mergeVariantAttributes(variantAttributes, {
        weightGrams: remoteWeight(remote),
      }));
    }
    const status = measurementStatus(item, variantAttributes, currentAttrs);
    return {
      definition,
      currentVariant,
      matches,
      remote,
      variantAttributes,
      status,
      report: {
        sku: definition.sku,
        sourceTitle,
        tapinMatches: matches.map((match) => ({
          id: match.product_id,
          title: match.title,
          weightGrams: match.weight,
          priceRial: match.price,
        })),
        action: remote
          ? 'matched'
          : matches.length > 1
            ? 'ambiguous-tapin-match'
            : matches.length === 1
              ? 'tapin-measurement-invalid'
              : 'no-tapin-match',
        missing: status.missing,
      },
    };
  });

  const allComplete = variantPlans.every((plan) => plan.status.complete);
  const requiresSafetyReview = item.requiresSafetyReview === true;
  const shouldDeactivate = requiresSafetyReview || !allComplete || item.forceInactive === true || item.preserveExistingActivation !== true;
  const tapinVariants = variantPlans
    .filter((plan) => plan.remote)
    .map((plan) => ({
      sku: plan.definition.sku,
      productId: Number(plan.remote.product_id),
      categoryId: String(plan.remote.category_id),
      weightGrams: remoteWeight(plan.remote),
      priceRial: Number(plan.remote.price),
      title: plan.remote.title,
      syncedAt: now,
    }));
  const nextAttrs = {
    ...currentAttrs,
    catalogDataStatus: allComplete ? 'complete' : 'incomplete',
    missingRequiredFields: allComplete ? [] : [item.measurementKeys.join(' or ')],
    safetyReviewRequired: requiresSafetyReview,
    dataSource: 'supplier-input-2026-12-04+tapin',
  };

  const set = {
    attrs: nextAttrs,
  };
  const arrayFilters = [];

  for (const [index, plan] of variantPlans.entries()) {
    const identifier = `variant${index}`;
    arrayFilters.push({ [`${identifier}.sku`]: plan.definition.sku });
    set[`variants.$[${identifier}].attributeValues`] = plan.variantAttributes;
    if (plan.remote) {
      const mappings = (plan.currentVariant.tapinMappings ?? [])
        .filter((mapping) => mapping?.shopId !== shopId)
        .concat({
          shopId,
          productId: Number(plan.remote.product_id),
          categoryId: String(plan.remote.category_id),
          syncedAt: now,
        });
      set[`variants.$[${identifier}].tapinProductId`] = Number(plan.remote.product_id);
      set[`variants.$[${identifier}].tapinCategoryId`] = String(plan.remote.category_id);
      set[`variants.$[${identifier}].tapinSyncedAt`] = now;
      set[`variants.$[${identifier}].tapinPriceRial`] = Number(plan.remote.price);
      set[`variants.$[${identifier}].tapinCatalogTitle`] = plan.remote.title;
      set[`variants.$[${identifier}].tapinMappings`] = mappings;
    }
    if (shouldDeactivate) {
      set[`variants.$[${identifier}].active`] = false;
      set[`variants.$[${identifier}].inventory.frozen`] = true;
    }
  }

  if (tapinVariants.length === 1) {
    const [variant] = tapinVariants;
    nextAttrs.tapinProductId = variant.productId;
    nextAttrs.tapinCategoryId = variant.categoryId;
    nextAttrs.tapinWeightGrams = variant.weightGrams;
    nextAttrs.tapinPriceRial = variant.priceRial;
    nextAttrs.tapinCatalogTitle = variant.title;
    nextAttrs.tapinSyncedAt = variant.syncedAt;
  } else if (tapinVariants.length > 1) {
    nextAttrs.tapinVariants = tapinVariants;
    nextAttrs.tapinVariantCount = tapinVariants.length;
    for (const key of ['tapinProductId', 'tapinCategoryId', 'tapinWeightGrams', 'tapinPriceRial', 'tapinCatalogTitle', 'tapinSyncedAt']) {
      delete nextAttrs[key];
    }
  }

  if (shouldDeactivate) {
    set.status = 'draft';
    set.showInCart = false;
  }

  return {
    action: shouldDeactivate ? 'update-and-deactivate' : 'update-catalog-data',
    missing: allComplete ? [] : [item.measurementKeys.join(' or ')],
    variantReports: variantPlans.map((plan) => plan.report),
    set,
    arrayFilters,
  };
}

async function main() {
  loadEnvFile('.env.local');
  if (process.env.NODE_ENV === 'production' && !allowProduction && !dryRun) {
    throw new Error('برای اجرای این migration در production باید --allow-production را صریحاً وارد کنید.');
  }
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI تنظیم نشده است.');

  const shopId = process.env.TAPIN_SHOP_ID?.trim();
  if (!shopId) throw new Error('TAPIN_SHOP_ID تنظیم نشده است.');

  const [tapinProducts, tapinCategories] = await Promise.all([
    loadTapinProducts(),
    loadTapinCategories(),
  ]);
  console.log(`کاتالوگ تاپین: ${tapinProducts.length} کالا، ${tapinCategories.length} دسته‌بندی.`);

  await mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 10_000,
    connectTimeoutMS: 10_000,
    socketTimeoutMS: 30_000,
  });

  try {
    const products = mongoose.connection.db.collection('products');
    const slugs = naturalCatalogInput.map((item) => item.slug);
    const skus = naturalCatalogInput.map((item) => item.sku);
    const existing = await products.find(
      { $or: [{ slug: { $in: slugs } }, { 'variants.sku': { $in: skus } }] },
      { projection: { slug: 1, title: 1, status: 1, showInCart: 1, attrs: 1, variants: 1 } },
    ).limit(100).maxTimeMS(10_000).toArray();

    const now = new Date();
    const report = [];
    let updated = 0;
    let skipped = 0;

    for (const item of naturalCatalogInput) {
      const product = locateProduct(existing, item);
      if (!product) {
        report.push({ title: item.title, action: 'local-product-missing' });
        skipped += 1;
        continue;
      }

      const update = buildUpdate(item, product, tapinProducts, shopId, now);
      report.push({
        slug: item.slug,
        title: item.title,
        currentStatus: product.status,
        variantReports: update.variantReports,
        missingLocalVariants: update.missingLocalVariants ?? [],
        action: update.action,
        missing: update.missing ?? [],
      });

      if (dryRun || !update.set) continue;
      const result = await products.updateOne(
        { _id: product._id, 'variants.sku': item.sku },
        { $set: update.set },
        { arrayFilters: update.arrayFilters },
      );
      if (result.matchedCount !== 1) throw new Error(`به‌روزرسانی ${item.slug} کامل نشد.`);
      updated += 1;
    }

    console.log(JSON.stringify({ dryRun, updated, skipped, report }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exitCode = 1;
});
