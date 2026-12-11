"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Box, Container, Grid, LinearProgress, Pagination, Stack, Typography } from "@mui/material";
import PaginationItem from "@mui/material/PaginationItem";
import { Search } from "lucide-react";
import ProductCard, { type ProductCardProps } from "@/components/product";
import { SearchField } from "@/components/ui/SearchField";
import { EmptyState } from "@/components/ui/States";
import { TEB_COLORS, TEB_RADII } from "@/theme/tokens";
import { formatFaNumber, normalizePersianText } from "@/lib/format";

type SearchViewProps = {
    query: string;
    page: number;
    pages: number;
    total: number;
    products: ProductCardProps[];
};

export default function SearchView({ query: initialQuery, page, pages, total, products }: SearchViewProps) {
    const router = useRouter();
    const [query, setQuery] = useState(initialQuery);
    const [isPending, startTransition] = useTransition();

    useEffect(() => setQuery(initialQuery), [initialQuery]);

    const pushQuery = useCallback((value: string) => {
        const normalized = normalizePersianText(value).replace(/[ \t]+/g, " ").trim().slice(0, 100);
        if (normalized === initialQuery) return;
        const href = normalized ? "/search?q=" + encodeURIComponent(normalized) : "/search";
        startTransition(() => router.push(href, { scroll: false }));
    }, [initialQuery, router]);

    const pushPage = useCallback((nextPage: number) => {
        const params = new URLSearchParams();
        if (initialQuery) params.set("q", initialQuery);
        if (nextPage > 1) params.set("page", String(nextPage));
        const queryString = params.toString();
        startTransition(() => router.push(queryString ? "/search?" + queryString : "/search", { scroll: false }));
    }, [initialQuery, router]);

    return (
        <Container maxWidth="lg" sx={{ py: { xs: 2.5, sm: 3.5, md: 5 }, px: { xs: 1.5, sm: 2.5 } }}>
            <Box
                component="section"
                aria-labelledby="search-title"
                sx={{
                    p: { xs: 2, sm: 2.75, md: 3.5 },
                    mb: { xs: 2.5, md: 3.5 },
                    borderRadius: `${TEB_RADII.lg}px`,
                    bgcolor: TEB_COLORS.softSurface,
                    border: `1px solid ${TEB_COLORS.border}`,
                }}
            >
                <Typography id="search-title" component="h1" variant="h3" sx={{ mb: 1.5, fontSize: { xs: "21px", sm: "24px", md: "28px" } }}>
                    جست‌وجو در فروشگاه طب احمدی
                </Typography>
                <SearchField
                    value={query}
                    onChange={setQuery}
                    placeholder="نام محصول، گیاه دارویی، دمنوش یا روغن را وارد کنید"
                    debounceMs={400}
                    onDebouncedChange={pushQuery}
                    onSubmit={pushQuery}
                />
                {initialQuery && (
                    <Typography component="p" variant="body2" aria-live="polite" sx={{ mt: 1.5, color: TEB_COLORS.textSecondary, fontWeight: 600 }}>
                        {formatFaNumber(total)} نتیجه برای «{initialQuery}»
                    </Typography>
                )}
            </Box>

            {isPending && <LinearProgress aria-label="در حال جست‌وجو" sx={{ mb: 2, borderRadius: 999 }} />}

            {products.length > 0 ? (
                <Stack spacing={3.5} aria-busy={isPending}>
                    <Grid container spacing={{ xs: 1.5, sm: 2, md: 2.5 }}>
                        {products.map((item, index) => (
                            <Grid key={item.id} size={{ xs: 6, sm: 4, md: 3 }}>
                                <ProductCard
                                    {...item}
                                    imageSizes="(max-width: 600px) 46vw, (max-width: 900px) 30vw, 260px"
                                    priorityImage={index < 4}
                                />
                            </Grid>
                        ))}
                    </Grid>

                    {pages > 1 && (
                        <Stack alignItems="center">
                            <Pagination
                                page={page}
                                count={pages}
                                onChange={(_, nextPage) => pushPage(nextPage)}
                                aria-label="صفحه‌های نتایج جست‌وجو"
                                getItemAriaLabel={(type, itemPage, selected) => {
                                    if (type === "page") return "صفحه " + formatFaNumber(itemPage ?? 1) + (selected ? "، صفحهٔ جاری" : "");
                                    if (type === "first") return "رفتن به صفحهٔ نخست";
                                    if (type === "last") return "رفتن به صفحهٔ پایانی";
                                    if (type === "next") return "رفتن به صفحهٔ بعد";
                                    if (type === "previous") return "رفتن به صفحهٔ قبل";
                                    return "صفحه";
                                }}
                                renderItem={(item) => (
                                    <PaginationItem {...item}>
                                        {typeof item.page === "number" ? formatFaNumber(item.page) : undefined}
                                    </PaginationItem>
                                )}
                            />
                        </Stack>
                    )}
                </Stack>
            ) : initialQuery ? (
                <EmptyState
                    icon={<Search size={26} />}
                    title={`نتیجه‌ای برای «${initialQuery}» پیدا نشد`}
                    description="نام کوتاه‌تر یا املای دیگری را امتحان کنید."
                    actionLabel="مشاهدهٔ همهٔ محصولات"
                    actionHref="/store"
                />
            ) : (
                <EmptyState
                    icon={<Search size={26} />}
                    title="محصول موردنظرتان را پیدا کنید"
                    description="نام محصول، گیاه دارویی، دمنوش یا روغن را جست‌وجو کنید."
                    actionLabel="ورود به فروشگاه"
                    actionHref="/store"
                />
            )}
        </Container>
    );
}
