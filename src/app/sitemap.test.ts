import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  products: vi.fn(),
  categories: vi.fn(),
  posts: vi.fn(),
  pages: vi.fn(),
  brands: vi.fn(),
}));

vi.mock("@/lib/cache", () => ({
  loadActiveProducts: mocks.products,
  loadCategoryTree: mocks.categories,
  loadPublishedBlogPosts: mocks.posts,
  loadPublishedPages: mocks.pages,
}));
vi.mock("@/seo/utils/url", () => ({ resolveSiteBaseUrl: () => new URL("https://tebahmadi.ir/") }));
vi.mock("@/seo/services/brandPages", () => ({ listPublicBrands: mocks.brands }));

import sitemap from "./sitemap";

describe("public sitemap", () => {
  beforeEach(() => {
    mocks.products.mockResolvedValue([]);
    mocks.categories.mockResolvedValue([]);
    mocks.posts.mockResolvedValue([]);
    mocks.pages.mockResolvedValue([]);
    mocks.brands.mockResolvedValue([]);
  });

  it("deduplicates public URLs and only publishes valid source update times", async () => {
    mocks.products.mockResolvedValue([
      { slug: "coconut-oil", updatedAt: "2026-12-29T10:00:00.000Z" },
      { slug: "coconut-oil", updatedAt: "invalid" },
    ]);
    mocks.categories.mockResolvedValue([
      { path: "oils", isActive: true, updatedAt: "2026-12-28T10:00:00.000Z" },
      { path: "oils", isActive: true, updatedAt: "invalid" },
      { path: "hidden", isActive: false },
    ]);
    mocks.pages.mockResolvedValue([
      { slug: "privacy", updatedAt: "2026-12-27T10:00:00.000Z" },
      { slug: "private-preview", seo: { noindex: true } },
    ]);
    mocks.brands.mockResolvedValue([{ slug: "noor", name: "NOOR" }]);

    const entries = await sitemap();
    const productEntries = entries.filter((entry) => entry.url.endsWith("/product/coconut-oil"));
    const categoryEntries = entries.filter((entry) => entry.url.endsWith("/store/oils"));

    expect(productEntries).toHaveLength(1);
    expect(categoryEntries).toHaveLength(1);
    expect(entries.some((entry) => entry.url.endsWith('/store/hidden'))).toBe(false);
    expect(productEntries[0]?.lastModified?.toISOString()).toBe("2026-12-29T10:00:00.000Z");
    expect(categoryEntries[0]?.lastModified?.toISOString()).toBe("2026-12-28T10:00:00.000Z");
    expect(entries.some((entry) => entry.url === "https://tebahmadi.ir/page/privacy")).toBe(true);
    expect(entries.some((entry) => entry.url === "https://tebahmadi.ir/social")).toBe(true);
    expect(entries.some((entry) => entry.url.endsWith("/page/private-preview"))).toBe(false);
    expect(entries.some((entry) => entry.url.endsWith("/brand/noor"))).toBe(true);
  });
});
