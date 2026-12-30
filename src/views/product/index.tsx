import type { CatalogPrices } from "@/campaigns/catalog";
import { formatCommerceUnit } from "@/lib/format";
import { Box, Container, Typography } from "@mui/material";
import Link from 'next/link';
import { Suspense } from "react";
import { notFound } from "next/navigation";
import ProductDetailView from "./components/view";
import SimilarProducts from "./components/similar";
import type { ProductDetailData } from "./data";
import { getProductDetail } from "./cached-data";
import { publicCatalogPrices, reducedPrice } from "@/campaigns/catalog";
import { resolveSiteBaseUrl, toAbsoluteUrl } from "@/seo/utils/url";
import { brandSlug } from '@/seo/brands';

const PRICE_CURRENCY = "IRR";

function serializeJsonLd(value: unknown): string | null {
    if (!value) return null;
    try {
        return JSON.stringify(value).replace(/</g, '\\u003c');
    } catch {
        return null;
    }
}

function sanitizeDescription(value?: string | null): string | undefined {
    if (!value) {
        return undefined;
    }
    const normalized = value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    return normalized.length > 0 ? normalized : undefined;
}

function formatPriceValue(value: number): string {
    if (Number.isInteger(value)) {
        return value.toString();
    }
    const rounded = Math.round(value * 100) / 100;
    return rounded.toFixed(2);
}

function collectProductImageUrls(product: ProductDetailData, base?: URL): string[] {
    const urls = new Set<string>();
    product.variants.forEach((variant) => {
        variant.media?.forEach((media) => {
            const source = media?.fullUrl ?? media?.previewUrl ?? media?.url;
            if (!source) {
                return;
            }
            urls.add(toAbsoluteUrl(source, base));
        });
    });
    return Array.from(urls);
}

type OfferEntry = {
    offer: Record<string, unknown>;
    price: number;
    inStock: boolean;
};

function buildOfferEntries(product: ProductDetailData, productUrl: string, campaignPrices: CatalogPrices): OfferEntry[] {
    const entries: OfferEntry[] = [];
    product.variants.forEach((variant) => {
        const priceValue = Number(variant.finalPrice);
        if (!Number.isFinite(priceValue) || priceValue <= 0) {
            return;
        }
        const campaignPrice=variant.inventoryQuantity>0 && ["fixed","per_unit"].includes(variant.priceModel) ? reducedPrice(priceValue,campaignPrices.get(variant.sku)) : undefined;
        const normalizedPrice = Math.max(0, campaignPrice ?? priceValue);
        // The catalog stores toman; schema.org IRR prices must be expressed in rial.
        const priceString = formatPriceValue(Math.round(normalizedPrice * 10));
        const inventoryQuantity = Number(variant.inventoryQuantity);
        const inStock = Number.isFinite(inventoryQuantity) ? inventoryQuantity > 0 : false;

        const offer: Record<string, unknown> = {
            "@type": "Offer",
            price: priceString,
            priceCurrency: PRICE_CURRENCY,
            availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
            url: `${productUrl}?variantId=${encodeURIComponent(variant.id)}`,
            itemCondition: "https://schema.org/NewCondition",
        };

        if (variant.priceModel === "per_unit" && variant.unitOfMeasure) {
            offer.priceSpecification = { "@type": "UnitPriceSpecification", price: priceString,
                priceCurrency: PRICE_CURRENCY, referenceQuantity: { "@type": "QuantitativeValue", value: 1,
                    unitText: formatCommerceUnit(variant.unitOfMeasure) } };
        }
        const sku = variant.sku?.trim();
        if (sku) {
            offer.sku = sku;
        }

        if (variant.offerEndsAt) {
            offer.priceValidUntil = variant.offerEndsAt;
        }

        if (Number.isFinite(inventoryQuantity) && inventoryQuantity >= 0) {
            offer.inventoryLevel = {
                "@type": "QuantitativeValue",
                value: Math.max(0, Math.floor(inventoryQuantity)),
            };
        }

        entries.push({
            offer,
            price: normalizedPrice,
            inStock,
        });
    });
    return entries;
}

function createOffersSchema(entries: OfferEntry[]): unknown {
    if (entries.length === 0) {
        return undefined;
    }
    if (entries.length === 1) {
        return entries[0].offer;
    }

    const pricesInRial = entries.map((entry) => Math.round(entry.price * 10));
    const lowPrice = Math.min(...pricesInRial);
    const highPrice = Math.max(...pricesInRial);
    const hasStock = entries.some((entry) => entry.inStock);

    return {
        "@type": "AggregateOffer",
        priceCurrency: PRICE_CURRENCY,
        offerCount: entries.length,
        lowPrice: formatPriceValue(lowPrice),
        highPrice: formatPriceValue(highPrice),
        offers: entries.map((entry) => entry.offer),
        availability: hasStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    };
}

export default async function ProductView({
    slug,
    searchParams,
}: {
    slug: string;
    searchParams?: Record<string, string | string[] | undefined>;
}) {
    const product = await getProductDetail(slug);
    if (!product) {
        notFound();
    }

    const rawVariantParam = searchParams?.variantId ?? searchParams?.variant;
    const initialVariantId = Array.isArray(rawVariantParam) ? rawVariantParam[0] : rawVariantParam;

    const baseUrl = resolveSiteBaseUrl();
    const productUrl = toAbsoluteUrl(`/product/${product.slug}`, baseUrl);
    const imageUrls = collectProductImageUrls(product, baseUrl ?? undefined);
    const offerEntries = buildOfferEntries(product, productUrl, await publicCatalogPrices());
    const offersSchema = createOffersSchema(offerEntries);
    const categories = (product.categories ?? [])
        .map((category) => category?.name?.trim())
        .filter((value): value is string => Boolean(value));
    const description = sanitizeDescription(product.description);

    const hasVariants = product.variants.length > 1;
    const productJsonLd: Record<string, unknown> = {
        "@context": "https://schema.org",
        "@type": hasVariants ? "ProductGroup" : "Product",
        "@id": productUrl,
        name: product.title,
        url: productUrl,
    };

    if (description) {
        productJsonLd.description = description;
    }
    if (imageUrls.length > 0) {
        productJsonLd.image = imageUrls;
    }
    const primarySku = product.variants[0]?.sku?.trim();
    if (primarySku && !hasVariants) {
        productJsonLd.sku = primarySku;
    }
    if (hasVariants) {
        productJsonLd.productGroupID = product.id;
        if (product.variantAttributes.length) productJsonLd.variesBy = product.variantAttributes.map((attribute) => attribute.label);
        productJsonLd.hasVariant = product.variants.map((variant) => {
            const variantUrl = `${productUrl}?variantId=${encodeURIComponent(variant.id)}`;
            const variantImages = variant.media.map((media) => media.fullUrl ?? media.previewUrl ?? media.url).filter((value): value is string => Boolean(value)).map((value) => toAbsoluteUrl(value, baseUrl));
            const offer = offerEntries.find((entry) => entry.offer.url === variantUrl)?.offer;
            return {
                '@type': 'Product',
                '@id': variantUrl,
                name: variant.attributesSummary ? `${product.title} · ${variant.attributesSummary}` : product.title,
                url: variantUrl,
                ...(variant.sku ? { sku: variant.sku } : {}),
                ...(variantImages.length ? { image: variantImages } : {}),
                ...(offer ? { offers: offer } : {}),
                ...(variant.attributeEntries.length ? { additionalProperty: variant.attributeEntries.map((attribute) => ({ '@type': 'PropertyValue', name: attribute.label, value: attribute.value })) } : {}),
                isVariantOf: { '@id': productUrl },
            };
        });
    }
    const brand = product.brand?.trim();
    if (brand) {
        productJsonLd.brand = {
            "@type": "Brand",
            name: brand,
        };
    }
    if (categories.length > 0) {
        productJsonLd.category = categories;
    }
    if (product.reviewStats?.total) {
        productJsonLd.aggregateRating = {
            "@type": "AggregateRating",
            ratingValue: product.reviewStats.averageRating.toFixed(1),
            reviewCount: product.reviewStats.total,
        };
    }
    if (offersSchema && !hasVariants) {
        productJsonLd.offers = offersSchema;
    }

    const serializedProductJsonLd = serializeJsonLd(productJsonLd);

    return (
        <>
            <Container maxWidth="lg" sx={{ my: 4 }}>
                {brand && <Typography component={Link} href={`/brand/${brandSlug(brand)}`} sx={{ display: 'inline-block', mb: 2, color: 'primary.main' }}>محصولات برند {brand}</Typography>}
                <ProductDetailView product={product} initialVariantId={initialVariantId} />

                <Suspense>
                    <SimilarProducts product={product} searchParams={searchParams} />
                </Suspense>
            </Container>
            {serializedProductJsonLd && (
                <Box
                    component="script"
                    type="application/ld+json"
                    sx={{ display: "none" }}
                    dangerouslySetInnerHTML={{ __html: serializedProductJsonLd }}
                />
            )}
        </>
    );
}
