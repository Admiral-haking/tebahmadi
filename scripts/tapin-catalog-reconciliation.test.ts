import { describe, expect, it } from 'vitest';

import { naturalCatalogInput } from './natural-catalog-input.mjs';
import {
  findTapinMatches,
  mergeVariantAttributes,
  normalizeCatalogText,
} from './tapin-catalog-reconciliation.mjs';

const products = [
  { product_id: 27274, title: 'روغن لاغری (چربی‌سوز قوی)', category_id: 'cat', weight: 73, price: 4790000 },
  { product_id: 27270, title: 'پودر عرقگیر', category_id: 'cat', weight: 39, price: 3570000 },
  { product_id: 27276, title: 'پودر عرقگیر کوچک', category_id: 'cat', weight: 15, price: 2570000 },
  { product_id: 27293, title: 'کپسول زودانزالی آقایان ۳ عددی', category_id: 'cat', weight: 10, price: 3900000 },
  { product_id: 27292, title: 'کپسول زودانزالی آقایان ۱۰ عددی', category_id: 'cat', weight: 20, price: 8970000 },
];

describe('Tapin catalog reconciliation', () => {
  it('normalizes Persian and Arabic spelling before matching', () => {
    expect(normalizeCatalogText('کپسول  ي  ك')).toBe(normalizeCatalogText('کپسول ی ک'));
  });

  it('finds an exact catalog product without guessing another item', () => {
    const matches = findTapinMatches(
      { slug: 'slimming-oil', title: 'روغن لاغری (چربی‌سوز قوی)' },
      products,
    );

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ product_id: 27274 });
  });

  it('keeps a shared title with distinct package counts ambiguous', () => {
    const matches = findTapinMatches(
      { slug: 'men-delay-herbal-capsules', title: 'کپسول گیاهی تأخیری آقایان' },
      products,
    );

    expect(matches.map((item: { product_id: number }) => item.product_id)).toEqual([27293, 27292]);
  });

  it('does not map a package size to a Tapin title without the same size', () => {
    const matches = findTapinMatches(
      { slug: 'tab-ahmadi-deodorant-powder', title: 'پودر عرق‌گیر طب احمدی – ۲۰ گرم' },
      products,
    );

    expect(matches).toEqual([]);
  });

  it('keeps existing variant dimensions while replacing the synced weight', () => {
    expect(
      mergeVariantAttributes(
        [
          { key: 'volumeMl', value: 60 },
          { key: 'weightGrams', value: 20 },
        ],
        { weightGrams: 73 },
      ),
    ).toEqual([
      { key: 'volumeMl', value: 60 },
      { key: 'weightGrams', value: 73 },
    ]);
  });

  it('resolves both capsule package variants independently', () => {
    const item = naturalCatalogInput.find((candidate) => candidate.slug === 'men-delay-herbal-capsules');
    const variants = (item as unknown as { variantDefinitions: Array<{ title: string }> }).variantDefinitions;
    const matches = variants.map((variant) =>
      findTapinMatches({ title: variant.title }, products)
        .map((product: { product_id: number }) => product.product_id),
    );

    expect(matches).toEqual([[27293], [27292]]);
  });
});
