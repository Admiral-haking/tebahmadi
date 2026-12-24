"use client";

import { useState } from "react";
import Link from "next/link";
import { Box, Card, CardContent, Stack, Typography } from "@mui/material";
import { ArrowLeft } from "lucide-react";
import OptimizedImage from "../image";
import { TEB_COLORS } from "@/theme/tokens";
import { PriceBlock } from "@/components/ui/PriceBlock";
import { calculateDiscountPercent, formatFaNumber, formatCommerceUnit } from "@/lib/format";
import FavoriteButton from '@/features/favorites/FavoriteButton';

export type ProductCardProps = {
    id: string;
    slug: string;
    href?: string;
    title: string;
    variantSubtitle?: string;
    finalPrice: number;
    campaignPrice?: number;
    campaignUnit?: string;
    originalPrice?: number;
    discountPercent?: number;
    inStock: boolean;
    stockCount?: number;
    rating?: number;
    reviewCount?: number;
    imageUrl?: string;
    colors?: string[];
    sizes?: string[];
    imageSizes?: string;
    priorityImage?: boolean;
};

function ProductArtworkPlaceholder() {
    return (
        <Stack alignItems="center" justifyContent="center" gap={0.75} sx={{ width: "100%", height: "100%", color: TEB_COLORS.primary }}>
            <Box component="svg" aria-hidden="true" viewBox="0 0 120 100" sx={{ width: "46%", maxWidth: 122, height: "auto" }}>
                <circle cx="60" cy="48" r="36" fill="#e1e9d8" />
                <g fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M37 73c13-13 25-26 39-48M54 55c-13 0-23-8-27-20 13 0 24 6 29 17M65 43c0-15 10-26 26-30-1 15-9 27-24 32M44 65c-11 0-19-5-25-14 12-1 23 3 28 11" />
                    <path d="M32 79h56" stroke="#b49a68" />
                </g>
            </Box>
            <Typography component="span" sx={{ color: "#566752", fontSize: { xs: "11px", sm: "12px" }, fontWeight: 500 }}>
                تصویر ثبت نشده
            </Typography>
        </Stack>
    );
}

export function ProductCard({
    id, slug, href: customHref, title, variantSubtitle, campaignPrice, campaignUnit, finalPrice, originalPrice, discountPercent,
    inStock, stockCount, imageUrl, sizes = [], imageSizes, priorityImage = false,
}: ProductCardProps) {
    const [failedImage, setFailedImage] = useState<string | undefined>();
    const resolvedDiscount = discountPercent ?? calculateDiscountPercent(originalPrice, finalPrice);
    const hasDiscount = typeof resolvedDiscount === "number" && resolvedDiscount > 0;
    const isLowStock = inStock && typeof stockCount === "number" && stockCount > 0 && stockCount <= 5;
    const variantLabel = variantSubtitle?.trim() || (sizes.length > 1
        ? `${formatFaNumber(sizes.length)} بسته‌بندی`
        : sizes[0]?.trim());
    const hasImage = Boolean(imageUrl?.trim() && imageUrl !== "/product-placeholder.svg" && failedImage !== imageUrl);
    const href = customHref ?? `/product/${slug}`;

    return (
        <Card
            component="article"
            sx={{
                display: "flex", flexDirection: "column", height: "100%", minWidth: 0,
                border: "1px solid #dfe5da", borderRadius: { xs: "14px", sm: "18px" },
                bgcolor: "#fff", boxShadow: "0 2px 6px rgba(34, 65, 46, .04)",
                overflow: "hidden",
                transition: "border-color 180ms ease, box-shadow 180ms ease",
                "@media (hover: hover)": {
                    "&:hover": { borderColor: "#a7bdac", boxShadow: "0 8px 24px rgba(34, 65, 46, .10)" },
                },
                "&:focus-within": { borderColor: TEB_COLORS.primary },
                "@media (prefers-reduced-motion: reduce)": { transition: "none" },
            }}
        >
            <Box
                component={Link}
                href={href}
                aria-label={title}
                sx={{
                    position: "relative", display: "block", width: "100%", aspectRatio: "1 / 1",
                    overflow: "hidden", textDecoration: "none",
                    background: "radial-gradient(ellipse at 50% 35%, #f9f8ef 0%, #edf1e5 100%)",
                    "&:focus-visible": { outline: `3px solid ${TEB_COLORS.primary}`, outlineOffset: "-3px" },
                }}
            >
                {hasImage ? (
                    <OptimizedImage
                        key={imageUrl}
                        alt={title}
                        src={imageUrl!}
                        fallbackSrc="/product-placeholder.svg"
                        fill
                        transparentBackground
                        priority={priorityImage}
                        fetchPriority={priorityImage ? "high" : "auto"}
                        loading={priorityImage ? undefined : "lazy"}
                        sizes={imageSizes ?? "(max-width: 600px) 46vw, (max-width: 900px) 30vw, 260px"}
                        style={{ objectFit: "contain" }}
                        onError={() => setFailedImage(imageUrl)}
                    />
                ) : <ProductArtworkPlaceholder />}
                {hasDiscount && inStock && (
                    <Box
                        component="span"
                        sx={{
                            position: "absolute", top: 8, right: 8, zIndex: 2,
                            px: 1, py: 0.4, borderRadius: "8px",
                            bgcolor: TEB_COLORS.primaryDark, color: "#fff",
                            fontSize: "12px", fontWeight: 700, lineHeight: 1.5,
                        }}
                    >
                        {formatFaNumber(resolvedDiscount)}٪ تخفیف
                    </Box>
                )}
            </Box>

            <CardContent sx={{
                p: { xs: 1.5, sm: 2 }, "&:last-child": { pb: { xs: 1.5, sm: 2 } },
                display: "flex", flexDirection: "column", gap: { xs: 1, sm: 1.25 }, flex: 1, minWidth: 0,
            }}>
                <Box sx={{ minWidth: 0, flex: "1 0 auto" }}>
                    <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap={0.5}>
                    <Typography
                        component={Link} href={href} title={title}
                        sx={{
                            color: TEB_COLORS.textPrimary, fontSize: { xs: "15px", sm: "17px" },
                            fontWeight: 700, lineHeight: 1.6,
                            display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
                            overflow: "hidden", overflowWrap: "anywhere", textDecoration: "none",
                            "&:hover": { color: TEB_COLORS.primary },
                            "&:focus-visible": { outline: `2px solid ${TEB_COLORS.primary}`, outlineOffset: 2 },
                        }}
                    >
                        {title}
                    </Typography>
                    <FavoriteButton id={id} title={title} />
                    </Stack>
                    {variantLabel && (
                        <Typography variant="caption" sx={{ display: "block", mt: 0.5, color: TEB_COLORS.textSecondary, overflowWrap: "anywhere" }}>
                            {variantLabel}
                        </Typography>
                    )}
                </Box>

                <Box sx={{ borderTop: "1px solid #e6e9e1", pt: 1.25 }}>
                    {campaignPrice!==undefined && <Typography variant="caption" color="success.dark">جشنواره از {formatFaNumber(campaignPrice)} تومان {campaignUnit && "برای هر " + formatCommerceUnit(campaignUnit)} · مشروط به تأیید سبد</Typography>}
                    <PriceBlock finalPrice={finalPrice} originalPrice={originalPrice} discountPercent={resolvedDiscount} size="md" />
                    <Stack direction="row" alignItems="center" gap={0.75} sx={{ mt: 0.75 }}>
                        <Box aria-hidden="true" sx={{
                            width: 7, height: 7, borderRadius: "50%", flexShrink: 0,
                            bgcolor: !inStock ? "#737968" : isLowStock ? "#b88934" : TEB_COLORS.primary,
                        }} />
                        <Typography variant="caption" sx={{
                            color: !inStock ? TEB_COLORS.textSecondary : isLowStock ? "#805d1e" : TEB_COLORS.primary,
                            fontWeight: 600, fontSize: "12px",
                        }}>
                            {!inStock ? "ناموجود" : isLowStock ? `فقط ${formatFaNumber(stockCount!)} عدد` : "موجود در انبار"}
                        </Typography>
                    </Stack>
                </Box>

                <Box
                    component={Link} href={href}
                    aria-label={inStock ? `مشاهده و انتخاب ${title}` : `مشاهده ${title}`}
                    sx={{
                        mt: "auto", minHeight: 44, px: 1, borderRadius: "10px",
                        display: "flex", alignItems: "center", justifyContent: "center", gap: 0.75,
                        fontSize: { xs: "13px", sm: "14px" }, fontWeight: 700, textDecoration: "none",
                        bgcolor: inStock ? TEB_COLORS.primary : "#f2f4ef",
                        color: inStock ? "#fff" : TEB_COLORS.primaryDark,
                        transition: "background-color 180ms ease",
                        "&:hover": { bgcolor: inStock ? TEB_COLORS.primaryDark : "#e5ebdf" },
                        "&:focus-visible": { outline: `3px solid ${TEB_COLORS.primary}`, outlineOffset: 2 },
                        "@media (prefers-reduced-motion: reduce)": { transition: "none" },
                    }}
                >
                    {inStock ? "مشاهده و انتخاب" : "مشاهده محصول"}
                    <ArrowLeft size={16} aria-hidden="true" />
                </Box>
            </CardContent>
        </Card>
    );
}
