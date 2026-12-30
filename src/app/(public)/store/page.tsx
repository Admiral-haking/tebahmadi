import Link from "next/link";
import type { Metadata } from "next";

import { Box, Container, Typography } from "@mui/material";

import { loadRootCategories } from "@/views/store/data";
import { generatePageMetadata } from "@/seo/services/metadataGenerator";
import CategoryArtwork from "@/components/category-artwork";
import { BrandIcon } from "@/components/brand-icons";
import { resolveBrandIconName } from "@/lib/brand-icons";
import { BRAND } from "@/config/brand";
import { resolveSiteBaseUrl } from "@/seo/utils/url";
import { buildStoreIndexJsonLd, serializeStoreJsonLd } from "@/views/store/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
    const { metadata } = await generatePageMetadata({
        slug: "/store",
        defaults: {
            title: "دسته‌بندی محصولات طبیعی و گیاهی",
            description: "دسته‌بندی‌های فروشگاه طب احمدی را ببینید، محصولات را مقایسه کنید و سفارش خود را ثبت کنید.",
        },
    });
    return metadata;
}

export default async function Page() {
    const categories = await loadRootCategories();
    const baseUrl = resolveSiteBaseUrl()?.toString() ?? BRAND.url;
    const jsonLd = serializeStoreJsonLd(buildStoreIndexJsonLd(categories, baseUrl, BRAND.name));

    return (
        <>
        <Container maxWidth="lg" className="teb-store-container" sx={{ py: 6 }}>
            <Box sx={{ textAlign: "center", mb: 4 }}>
                <Typography variant="h4" gutterBottom>
                    دسته‌بندی‌های فروشگاه
                </Typography>
                <Typography variant="body1" color="text.secondary">
                    برای شروع، یکی از دسته‌بندی‌های اصلی را انتخاب کنید تا محصولات مرتبط نمایش داده شوند.
                </Typography>
            </Box>
            {categories.length > 0 && (
                <Box component="nav" aria-label="دسته‌بندی‌های فروشگاه" sx={{
                    display: 'flex', flexWrap: 'wrap', justifyContent: 'center',
                    alignItems: 'stretch', gap: { xs: 1.25, sm: 2, md: 2.5 },
                    maxWidth: 1050, mx: 'auto', my: { xs: 3, md: 5 },
                }}>
                    {categories.map((category) => (
                        <Box key={category.id} component={Link} href={`/store/${category.path}`}
                            sx={{
                                display: 'flex', flexDirection: 'column', alignItems: 'center',
                                justifyContent: 'flex-start', gap: { xs: 1, sm: 1.5 },
                                flex: { xs: '0 1 calc((100% - 10px) / 2)', sm: '0 1 calc((100% - 32px) / 3)', md: '0 1 184px' },
                                maxWidth: { xs: 200, sm: 220, md: 184 }, minWidth: 0,
                                p: { xs: 1.25, sm: 2 }, border: '1px solid',
                                borderColor: 'divider', borderRadius: { xs: 3, sm: 4 },
                                bgcolor: 'background.paper', color: 'text.primary', textDecoration: 'none',
                                boxShadow: '0 5px 18px rgba(34, 72, 54, .06)',
                                transition: 'border-color 180ms ease, box-shadow 180ms ease, transform 180ms ease',
                                '&:hover': { borderColor: 'primary.main', boxShadow: '0 9px 24px rgba(34, 72, 54, .13)', transform: 'translateY(-3px)' },
                                '&:focus-visible': { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: 3 },
                                '@media (prefers-reduced-motion: reduce)': { transition: 'none', '&:hover': { transform: 'none' } },
                            }}>
                            <Box sx={{
                                position: 'relative', width: { xs: 84, sm: 112, md: 128 },
                                maxWidth: '100%', aspectRatio: '1', borderRadius: { xs: 2.5, sm: 3 },
                                overflow: 'hidden', bgcolor: 'action.hover', display: 'grid', placeItems: 'center',
                            }}>
                                <CategoryArtwork category={category} fallback={
                                    <Box sx={{ width: '48%', aspectRatio: '1', color: 'primary.main' }}>
                                        <BrandIcon name={resolveBrandIconName(category.name, category.path)} size="100%" />
                                    </Box>
                                } />
                            </Box>
                            <Typography component="span" variant="body2" sx={{
                                textAlign: 'center', fontWeight: 700, lineHeight: 1.6,
                                fontSize: { xs: '.82rem', sm: '.95rem' }, overflowWrap: 'anywhere',
                            }}>
                                {category.name}
                            </Typography>
                        </Box>
                    ))}
                </Box>
            )}
            {categories.length === 0 && (
                <Box sx={{ py: 6, textAlign: 'center' }}>
                    <Typography variant="h6">هنوز دسته‌بندی‌ای در فروشگاه فعال نشده است.</Typography>
                    <Typography variant="body2" color="text.secondary">
                        برای مشاهده محصولات ابتدا از بخش مدیریت دسته‌بندی ایجاد کنید.
                    </Typography>
                </Box>
            )}
        </Container>
        {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} /> : null}
        </>
    );
}
