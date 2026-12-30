import type { StoreCategoryContext, StoreCategorySummary } from "./data";

export function categoryPageDescription(context: StoreCategoryContext) {
  if (context.active.seoDescription?.trim()) return context.active.seoDescription.trim();
  return `محصولات دستهٔ ${context.active.name} طب احمدی را ببینید، مشخصات و قیمت‌ها را مقایسه کنید و سفارش خود را آنلاین ثبت کنید.`;
}

function categoryUrl(baseUrl: string, path: string) {
  const encoded = path.split("/").map((segment) => encodeURIComponent(segment.trim())).filter(Boolean).join("/");
  return new URL(`/store/${encoded}`, baseUrl).toString();
}

export function buildStoreIndexJsonLd(categories: StoreCategorySummary[], baseUrl: string, siteName: string) {
  const storeUrl = new URL("/store", baseUrl).toString();
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": storeUrl,
    name: "دسته‌بندی محصولات طب احمدی",
    description: "دسته‌بندی‌های فروشگاه طب احمدی را ببینید، مشخصات محصولات طبیعی را مقایسه کنید و سفارش خود را ثبت کنید.",
    url: storeUrl,
    isPartOf: { "@type": "WebSite", name: siteName, url: new URL("/", baseUrl).toString() },
    breadcrumb: {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "خانه", item: new URL("/", baseUrl).toString() },
        { "@type": "ListItem", position: 2, name: "فروشگاه", item: storeUrl },
      ],
    },
    mainEntity: {
      "@type": "ItemList",
      itemListElement: categories.map((category, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: category.name,
        url: categoryUrl(baseUrl, category.path),
      })),
    },
  };
}

export function buildStoreCategoryJsonLd(context: StoreCategoryContext, baseUrl: string, siteName: string) {
  const breadcrumbs = [
    { name: "فروشگاه", url: new URL("/store", baseUrl).toString() },
    ...context.breadcrumbs.map((category) => ({
      name: category.name,
      url: categoryUrl(baseUrl, category.path),
    })),
  ];
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": categoryUrl(baseUrl, context.active.path),
    name: context.active.name,
    description: categoryPageDescription(context),
    url: categoryUrl(baseUrl, context.active.path),
    isPartOf: {
      "@type": "WebSite",
      name: siteName,
      url: new URL("/", baseUrl).toString(),
    },
    breadcrumb: {
      "@type": "BreadcrumbList",
      itemListElement: breadcrumbs.map((breadcrumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: breadcrumb.name,
        item: breadcrumb.url,
      })),
    },
  };
}

export function serializeStoreJsonLd(value: unknown): string | null {
  if (!value) return null;
  try {
    return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  } catch {
    return null;
  }
}
