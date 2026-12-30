import { describe, expect, it } from "vitest";
import { buildStoreCategoryJsonLd, buildStoreIndexJsonLd, categoryPageDescription } from "./seo";

const context = {
  root: { id: "root", name: "روغن‌های طبیعی", slug: "oils", path: "oils", depth: 0, parentId: null, seoDescription: "توضیح دستهٔ اصلی" },
  active: { id: "child", name: "روغن نارگیل", slug: "coconut", path: "oils/coconut", depth: 1, parentId: "root" },
  breadcrumbs: [
    { id: "root", name: "روغن‌های طبیعی", slug: "oils", path: "oils", depth: 0, parentId: null },
    { id: "child", name: "روغن نارگیل", slug: "coconut", path: "oils/coconut", depth: 1, parentId: "root" },
  ],
  children: [],
  productTypes: [],
  filterAttributes: [],
  productTypeIds: [],
};

describe("store category SEO", () => {
  it("uses category-specific descriptions for nested categories", () => {
    expect(categoryPageDescription(context)).toContain("روغن نارگیل");
    expect(categoryPageDescription(context)).not.toBe("توضیح دستهٔ اصلی");
  });

  it("uses saved title and description for each nested category", () => {
    const category = {
      ...context,
      active: { ...context.active, seoTitle: "روغن نارگیل اصل", seoDescription: "توضیح ثبت‌شده برای این دسته" },
    };
    expect(categoryPageDescription(category)).toBe("توضیح ثبت‌شده برای این دسته");
    expect(category.active.seoTitle).toBe("روغن نارگیل اصل");
  });

  it("describes category pages as collections with a complete breadcrumb", () => {
    const data = buildStoreCategoryJsonLd(context, "https://tebahmadi.ir", "طب احمدی");
    expect(data["@type"]).toBe("CollectionPage");
    expect((data.breadcrumb as { itemListElement: unknown[] }).itemListElement).toHaveLength(3);
    expect(data.url).toBe("https://tebahmadi.ir/store/oils/coconut");
  });

  it("describes the store index and links its category entries", () => {
    const data = buildStoreIndexJsonLd([context.active], "https://tebahmadi.ir", "طب احمدی");
    expect(data["@type"]).toBe("CollectionPage");
    expect(data.mainEntity.itemListElement[0]?.url).toBe("https://tebahmadi.ir/store/oils/coconut");
  });
});
