import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadSiteInfo: vi.fn(),
  resolveSeoForRoute: vi.fn(),
}));

vi.mock("@/lib/cache", () => ({ loadSiteInfo: mocks.loadSiteInfo }));
vi.mock("./metaResolve", () => ({ resolveSeoForRoute: mocks.resolveSeoForRoute }));
vi.mock("@/seo/utils/url", () => ({
  resolveSiteBaseUrl: () => new URL("https://tebahmadi.ir/"),
  buildMediaUrl: (id: string, base?: URL) => new URL(`/api/media/${id}`, base).toString(),
}));

import { generatePageMetadata } from "./metadataGenerator";
import { normalizeMetadataText } from "./metadataText";

describe("shared page metadata", () => {
  it("exports bounded plain-text normalization for root metadata", () => {
    expect(normalizeMetadataText("<b>عنوان</b>   خیلی طولانی", 8)).toBe("عنوان…");
  });

  beforeEach(() => {
    mocks.loadSiteInfo.mockResolvedValue({ appName: "طب احمدی" });
    mocks.resolveSeoForRoute.mockResolvedValue({});
  });

  it("normalizes long HTML descriptions and keeps the canonical route", async () => {
    const longDescription = `<p>${"توضیحات روشن برای انتخاب آگاهانه محصول طبیعی. ".repeat(8)}</p>`;
    const { metadata } = await generatePageMetadata({
      slug: "/product/sample",
      defaults: { title: "روغن نارگیل", description: longDescription },
    });

    expect(metadata.description).not.toContain("<p>");
    expect(Array.from(String(metadata.description)).length).toBeLessThanOrEqual(160);
    expect(metadata.alternates?.canonical).toBe("https://tebahmadi.ir/product/sample");
  });

  it("removes query and fragment from canonical URLs and preserves noindex", async () => {
    mocks.resolveSeoForRoute.mockResolvedValue({ canonical: "/product/sample/?utm_source=test#details", noindex: true });
    const { metadata } = await generatePageMetadata({ slug: "/product/sample" });

    expect(metadata.alternates?.canonical).toBe("https://tebahmadi.ir/product/sample");
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
  });

  it("keeps the brand in a bounded title", async () => {
    const { metadata } = await generatePageMetadata({
      slug: "/product/sample",
      defaults: { title: "روغن گیاهی طبیعی " + "برای مراقبت روزانه از پوست و مو ".repeat(8) },
    });

    expect(metadata.title).toContain("طب احمدی");
    expect(Array.from(String(metadata.title)).length).toBeLessThanOrEqual(70);
  });

  it("sets localized Open Graph defaults and supports article pages", async () => {
    const { metadata } = await generatePageMetadata({ slug: "/blog/example", openGraphType: "article" });
    expect(metadata.openGraph).toMatchObject({ type: "article", locale: "fa_IR" });
  });
});
