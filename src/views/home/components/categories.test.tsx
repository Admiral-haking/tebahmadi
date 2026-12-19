import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CategoryTile, getCategoryDisplayName } from "./categories";

describe("home category visual identity", () => {
  it("shows the uploaded category image before the icon", () => {
    const markup = renderToStaticMarkup(
      <CategoryTile category={{
        id: "category-oils", name: "روغن‌های طبیعی", slug: "oils", path: "oils",
        depth: 0, parentId: null,
        imageId: "6b269eb1d288fcbb569df15d", mediaId: "6b269eb3d288fcbb569df16a",
      }} />,
    );

    expect(markup).toContain('src="/api/media/6b269eb1d288fcbb569df15d?type=thumb"');
  });

  it("uses the uploaded icon when there is no category image", () => {
    const markup = renderToStaticMarkup(
      <CategoryTile category={{
        id: "category-oils", name: "روغن‌های طبیعی", slug: "oils", path: "oils",
        depth: 0, parentId: null, mediaId: "6b269eb3d288fcbb569df16a",
      }} />,
    );

    expect(markup).toContain('src="/api/media/6b269eb3d288fcbb569df16a?type=thumb"');
  });

  it("keeps media-less categories named and linked with the generic icon", () => {
    const markup = renderToStaticMarkup(
      <CategoryTile
        category={{
          id: "cat-cardamom",
          name: "",
          slug: "cardamom",
          path: "cardamom",
          depth: 0,
          parentId: null,
          mediaId: null,
        }}
      />,
    );

    expect(getCategoryDisplayName("", "cardamom")).toBe("دسته‌بندی cardamom");
    expect(markup).toContain('href="/store/cardamom"');
    expect(markup).toContain('data-brand-icon="category"');
    expect(markup).toContain("دسته‌بندی cardamom");
  });
});
