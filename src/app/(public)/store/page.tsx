import Link from "next/link";
import type { Metadata } from "next";

import { Box, Button, Container, Stack, Typography } from "@mui/material";

import { loadRootCategories } from "@/views/store/data";
import { generatePageMetadata } from "@/seo/services/metadataGenerator";
import CategoryArtwork from "@/components/category-artwork";
import { BrandIcon } from "@/components/brand-icons";
import { resolveBrandIconName } from "@/lib/brand-icons";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
    const { metadata } = await generatePageMetadata({ slug: "/store" });
    return metadata;
}

export default async function Page() {
    const categories = await loadRootCategories();

    return (
        <Container maxWidth="lg" className="teb-store-container" sx={{ py: 6 }}>
            <Box sx={{ textAlign: "center", mb: 4 }}>
                <Typography variant="h4" gutterBottom>
                    دسته‌بندی‌های فروشگاه
                </Typography>
                <Typography variant="body1" color="text.secondary">
                    برای شروع، یکی از دسته‌بندی‌های اصلی را انتخاب کنید تا محصولات مرتبط نمایش داده شوند.
                </Typography>
            </Box>
            <Stack direction="row" justifyContent={{ xs: 'center', md: 'start' }} flexWrap="wrap" gap={2} sx={{ my: 4 }}>

                {categories.map((category) => (
                    <Button
                        key={category.id}
                        component={Link}
                        href={`/store/${category.path}`}

                        size="small"
                        sx={{ position: 'relative', display: 'block' }}
                    >

                        <Box sx={{
                            position: 'relative',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            direction: 'rtl',
                            mx: 'auto',
                            width: 80,
                            height: 80,
                            borderRadius: '50%',
                            overflow: 'hidden',
                            bgcolor: 'background.paper'
                        }}>
                            <CategoryArtwork key={category.id} category={category} fallback={
                                <Box sx={{ width: 40, height: 40, color: 'primary.main' }}>
                                    <BrandIcon name={resolveBrandIconName(category.name, category.path)} size="100%" />
                                </Box>
                            } />
                        </Box>


                        <Box sx={{
                            textAlign: 'center',
                            '& *': {
                                textAlign: 'center',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                maxWidth: '100%'
                            }
                        }}>
                            <Typography variant="body2" component="p">
                                {category.name}
                            </Typography>
                        </Box>
                    </Button>
                ))}
            </Stack>
            {categories.length === 0 && (
                <Box sx={{ py: 6, textAlign: 'center' }}>
                    <Typography variant="h6">هنوز دسته‌بندی‌ای در فروشگاه فعال نشده است.</Typography>
                    <Typography variant="body2" color="text.secondary">
                        برای مشاهده محصولات ابتدا از بخش مدیریت دسته‌بندی ایجاد کنید.
                    </Typography>
                </Box>
            )}
        </Container>
    );
}
