function hasValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0;
  if (typeof value === 'string') return value.trim().length > 0;
  return value !== null && value !== undefined;
}

function readAttribute(attributes, key) {
  if (!Array.isArray(attributes)) return undefined;
  return attributes.find((attribute) => attribute?.key === key)?.value;
}

export function getNaturalVariantDefinitions(product) {
  if (Array.isArray(product?.variantDefinitions) && product.variantDefinitions.length > 0) {
    return product.variantDefinitions;
  }

  return [{
    sku: product?.sku,
    attributeValues: product?.variantAttributeValues ?? [],
    title: product?.title,
  }];
}

/**
 * Returns the required data groups that are still absent from the supplier
 * input. Each measurement group is an OR group: volume OR weight is enough
 * for products whose packaging may be expressed in either unit.
 */
export function getMissingNaturalProductFields(product) {
  const missing = [];
  const attrs = product?.attrs && typeof product.attrs === 'object' ? product.attrs : {};

  if (!hasValue(product?.title)) missing.push('title');
  if (!hasValue(product?.description)) missing.push('description');

  const measurementKeys = Array.isArray(product?.measurementKeys) ? product.measurementKeys : [];
  if (measurementKeys.length > 0) {
    const variants = getNaturalVariantDefinitions(product);
    const hasMeasurement = variants.length > 0 && variants.every((variant) => measurementKeys.some((key) =>
      hasValue(attrs[key]) || hasValue(readAttribute(variant.attributeValues, key)),
    ));
    if (!hasMeasurement) missing.push(measurementKeys.join(' or '));
  }

  return missing;
}

export function canActivateNaturalProduct(product) {
  return product?.publishRequested === true
    && product?.requiresSafetyReview !== true
    && getMissingNaturalProductFields(product).length === 0;
}
