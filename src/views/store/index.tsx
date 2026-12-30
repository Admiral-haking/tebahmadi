import { Box, Container } from "@mui/material";
import { Suspense } from "react";
import Hero from "./components/hero";
import StoreProductGrid from "./components/grid";
import type { StoreCategoryContext } from "./data";
import StoreProductGridSkeleton from "./components/grid-skeleton";
import { loadSiteInfo } from "@/lib/cache";
import { resolveSiteBaseUrl } from "@/seo/utils/url";
import { BRAND } from "@/config/brand";
import { buildStoreCategoryJsonLd, serializeStoreJsonLd } from "./seo";

export type StoreViewSearchParams = Record<string, string | string[] | undefined>;

export default async function StoreView({
    searchParams,
    context,
}: {
    searchParams: StoreViewSearchParams;
    context: StoreCategoryContext;
}) {
    const siteInfo = await loadSiteInfo();

    const baseUrl = resolveSiteBaseUrl()?.toString() ?? BRAND.url;
    const categoryJsonLd = buildStoreCategoryJsonLd(context, baseUrl, siteInfo?.appName || BRAND.name);
    const serializedStoreJsonLd = serializeStoreJsonLd(categoryJsonLd);

    return (
        <>
            <Container maxWidth="lg" className="teb-store-container" sx={{ position: "relative", my: 4 }}>
                <Hero
                    category={context}
                    searchParams={await searchParams}
                    siteTitle={siteInfo?.appName || BRAND.name}
                />
                {context.active.description?.trim() && <Box sx={{ mt: 3, p: { xs: 2, md: 3 }, borderRadius: 3, bgcolor: 'background.paper', whiteSpace: 'pre-line', lineHeight: 2 }}>{context.active.description.trim()}</Box>}

                <Box sx={{ my: 4 }}>
                    <Suspense fallback={<StoreProductGridSkeleton />}>
                        <StoreProductGrid
                            searchParams={await searchParams}
                            category={context}
                        />
                    </Suspense>
                </Box>
            </Container>
            {serializedStoreJsonLd && (
                <Box
                    component="script"
                    type="application/ld+json"
                    sx={{ display: "none" }}
                    dangerouslySetInnerHTML={{ __html: serializedStoreJsonLd }}
                />
            )}
        </>
    );
}
