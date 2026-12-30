import type { Metadata } from "next";
import SearchView from "@/views/search";
import type { RawSearchParams } from "@/views/store/components/search-params";
import { loadStoreProducts } from "@/views/store/components/product-loader";
import { normalizePersianText } from "@/lib/format";
import { generatePageMetadata } from "@/seo/services/metadataGenerator";

type SearchPageProps = {
    searchParams: Promise<RawSearchParams>;
};

function readQuery(value: string | string[] | undefined): string {
    const raw = Array.isArray(value) ? value[0] : value;
    return normalizePersianText(raw ?? "").replace(/[ \t]+/g, " ").trim().slice(0, 100);
}

function readPage(value: string | string[] | undefined): number {
    const raw = Array.isArray(value) ? value[0] : value;
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) && parsed > 0 ? Math.min(parsed, 10_000) : 1;
}

export async function generateMetadata({ searchParams }: SearchPageProps): Promise<Metadata> {
    const params = await searchParams;
    const query = readQuery(params.q);

    const { metadata } = await generatePageMetadata({
        slug: "/search",
        defaults: {
            title: query ? `جست‌وجو برای «${query}»` : "جست‌وجوی محصولات",
            description: "محصولات طبیعی و گیاهی طب احمدی را جست‌وجو کنید.",
            noindex: true,
        },
    });
    return metadata;
}

export default async function Page({ searchParams }: SearchPageProps) {
    const params = await searchParams;
    const query = readQuery(params.q);
    const requestedPage = readPage(params.page);

    const result = query
        ? await loadStoreProducts(
              { q: query, page: String(requestedPage) },
              { activeCategoryId: "", productTypeIds: [] },
          )
        : { products: [], total: 0, pages: 1, currentPage: 1, pageSize: 24 };

    return (
        <SearchView
            query={query}
            page={result.currentPage}
            pages={result.pages}
            total={result.total}
            products={result.products}
        />
    );
}
