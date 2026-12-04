const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

function normalizeDigits(value) {
  return value.replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)));
}

/**
 * Normalizes the small spelling differences used by the supplier and Tapin
 * without transliterating or inventing a product name.
 */
export function normalizeCatalogText(value) {
  return normalizeDigits(String(value ?? ''))
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[\u200c\u200d]/g, ' ')
    .replace(/تأخیری|تاخیری/g, 'زودانزالی')
    .replace(/پرو\s+ویتامینه/g, 'تقویت')
    .replace(/عرق\s+گیر/g, 'عرقگیر')
    .replace(/[^0-9\u0600-\u06ff]+/gi, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
}

function tokens(value) {
  return new Set(normalizeCatalogText(value).split(' ').filter(Boolean));
}

function scoreMatch(sourceTitle, candidateTitle) {
  const sourceTokens = tokens(sourceTitle);
  const candidateTokens = tokens(candidateTitle);
  if (!sourceTokens.size || !candidateTokens.size) return 0;

  let overlap = 0;
  for (const token of candidateTokens) {
    if (sourceTokens.has(token)) overlap += 1;
  }

  return overlap / candidateTokens.size;
}

function numericTokens(value) {
  return new Set(normalizeCatalogText(value).split(' ').filter((token) => /^\d+$/.test(token)));
}

/**
 * Returns only the best candidates. A tie is intentional: callers must not
 * choose a package/count variant without an explicit source value.
 */
export function findTapinMatches(item, products) {
  const sourceTitle = normalizeCatalogText(item?.title);
  if (!sourceTitle) return [];

  const exact = products.filter((product) => normalizeCatalogText(product?.title) === sourceTitle);
  if (exact.length) return exact;

  const scored = products
    .map((product, index) => ({ product, score: scoreMatch(item.title, product?.title), index }))
    .filter(({ score }) => score >= 0.6)
    .filter(({ product }) => {
      const sourceNumbers = numericTokens(item.title);
      if (!sourceNumbers.size) return true;
      const candidateNumbers = numericTokens(product?.title);
      return [...sourceNumbers].some((number) => candidateNumbers.has(number));
    })
    .sort((left, right) => right.score - left.score || left.index - right.index);
  if (!scored.length) return [];

  const best = scored[0].score;
  return scored.filter(({ score }) => Math.abs(score - best) < 0.0001).map(({ product }) => product);
}

export function mergeVariantAttributes(existingAttributes, additions) {
  const merged = Array.isArray(existingAttributes)
    ? existingAttributes.filter((item) => item && item.key).map((item) => ({ ...item }))
    : [];

  for (const [key, value] of Object.entries(additions ?? {})) {
    if (value === undefined || value === null) continue;
    const index = merged.findIndex((item) => item.key === key);
    if (index >= 0) merged[index] = { key, value };
    else merged.push({ key, value });
  }

  return merged;
}
