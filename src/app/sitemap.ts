import type { ProductDocument } from "@/catalog/models/Product";
import type { CategoryDocument } from "@/catalog/models/Category";
import type { BlogPostDocument } from "@/content/models/BlogPost";
import type { PageDocument } from "@/content/models/Page";
import { loadActiveProducts, loadCategoryTree, loadPublishedBlogPosts, loadPublishedPages } from "@/lib/cache";
import { resolveSiteBaseUrl } from "@/seo/utils/url";
import { listPublicBrands } from "@/seo/services/brandPages";

export const revalidate = 3600;

type LeanProduct = Partial<ProductDocument> & { slug?: string; updatedAt?: unknown; createdAt?: unknown };
type LeanCategory = Partial<CategoryDocument> & { path?: unknown; updatedAt?: unknown; createdAt?: unknown };
type LeanPost = Partial<BlogPostDocument> & { slug?: string; updatedAt?: unknown; publishedAt?: unknown; createdAt?: unknown };
type LeanPage = Partial<PageDocument> & { slug?: string; updatedAt?: unknown; publishedAt?: unknown; createdAt?: unknown };
type SitemapEntry = {
  url: string;
  lastModified?: Date;
  changeFrequency?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: number;
};

function safeDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function publicRouteUrl(baseUrl: string, section: string, value: string) {
  const segments = value.split("/").map((segment) => segment.trim()).filter(Boolean);
  return `${baseUrl}/${section}/${segments.map(encodeURIComponent).join("/")}`;
}

function deduplicate(entries: SitemapEntry[]): SitemapEntry[] {
  const byUrl = new Map<string, SitemapEntry>();
  for (const entry of entries) {
    const previous = byUrl.get(entry.url);
    if (!previous) {
      byUrl.set(entry.url, entry);
      continue;
    }
    const oldDate = previous.lastModified instanceof Date ? previous.lastModified : undefined;
    const nextDate = entry.lastModified instanceof Date ? entry.lastModified : undefined;
    const lastModified = oldDate && nextDate
      ? new Date(Math.max(oldDate.getTime(), nextDate.getTime()))
      : oldDate ?? nextDate;
    byUrl.set(entry.url, {
      ...previous,
      ...(lastModified ? { lastModified } : {}),
      priority: Math.max(previous.priority ?? 0, entry.priority ?? 0),
    });
  }
  return Array.from(byUrl.values()).sort((a, b) => a.url.localeCompare(b.url));
}

export default async function sitemap() {
  const baseUrl = ((await resolveSiteBaseUrl())?.toString() || "https://tebahmadi.ir").replace(/\/+$/, "");

  const [products, categories, blogPosts, pages, brands] = await Promise.all([
    loadActiveProducts().catch((): LeanProduct[] => []) as Promise<LeanProduct[]>,
    loadCategoryTree().catch((): LeanCategory[] => []) as Promise<LeanCategory[]>,
    loadPublishedBlogPosts().catch((): LeanPost[] => []) as Promise<LeanPost[]>,
    loadPublishedPages().catch((): LeanPage[] => []) as Promise<LeanPage[]>,
    listPublicBrands().catch(() => []),
  ]);

  const staticRoutes: SitemapEntry[] = [
    { url: baseUrl, changeFrequency: "daily", priority: 1.0 },
    { url: `${baseUrl}/store`, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/blog`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${baseUrl}/brands`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${baseUrl}/social`, changeFrequency: "monthly", priority: 0.4 },
    ...["about", "contact", "licenses", "privacy", "terms"].map((slug) => ({
      url: `${baseUrl}/page/${encodeURIComponent(slug)}`,
      changeFrequency: "yearly" as const,
      priority: 0.4,
    })),
  ];

  const productRoutes: SitemapEntry[] = products
    .filter((product) => typeof product.slug === "string" && product.slug.trim())
    .map((product) => {
      const lastModified = safeDate(product.updatedAt ?? product.createdAt);
      return {
        url: publicRouteUrl(baseUrl, "product", String(product.slug)),
        ...(lastModified ? { lastModified } : {}),
        changeFrequency: "weekly",
        priority: 0.8,
      };
    });

  const categoryRoutes: SitemapEntry[] = categories
    .filter((category) => category.isActive === true && typeof category.path === "string" && category.path.trim())
    .map((category) => {
      const lastModified = safeDate(category.updatedAt ?? category.createdAt);
      return {
        url: publicRouteUrl(baseUrl, "store", String(category.path)),
        ...(lastModified ? { lastModified } : {}),
        changeFrequency: "weekly",
        priority: 0.7,
      };
    });

  const blogRoutes: SitemapEntry[] = blogPosts
    .filter((post) => typeof post.slug === "string" && post.slug.trim() && (post.seo as { noindex?: boolean } | undefined)?.noindex !== true)
    .map((post) => {
      const lastModified = safeDate(post.updatedAt ?? post.publishedAt ?? post.createdAt);
      return {
        url: publicRouteUrl(baseUrl, "blog", String(post.slug)),
        ...(lastModified ? { lastModified } : {}),
        changeFrequency: "monthly",
        priority: 0.6,
      };
    });

  const pageRoutes: SitemapEntry[] = pages
    .filter((page) => typeof page.slug === "string" && page.slug.trim() && (page.seo as { noindex?: boolean } | undefined)?.noindex !== true)
    .map((page) => {
      const lastModified = safeDate(page.updatedAt ?? page.publishedAt ?? page.createdAt);
      return {
        url: publicRouteUrl(baseUrl, "page", String(page.slug)),
        ...(lastModified ? { lastModified } : {}),
        changeFrequency: "monthly",
        priority: 0.5,
      };
    });

  const brandRoutes: SitemapEntry[] = brands.map((brand) => ({
    url: publicRouteUrl(baseUrl, "brand", brand.slug),
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  return deduplicate([...staticRoutes, ...productRoutes, ...categoryRoutes, ...blogRoutes, ...pageRoutes, ...brandRoutes]);
}
