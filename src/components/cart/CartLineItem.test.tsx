import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./useCart", () => ({
  useCart: () => ({
    updateQty: vi.fn(),
    updateRequestedQty: vi.fn(),
    removeLine: vi.fn(),
    saveForLater: vi.fn(),
    moveSavedToCart: vi.fn(),
    removeSavedLine: vi.fn(),
  }),
}));

vi.mock("@/components/image", () => ({
  default: ({ src, alt, loading, sizes }: { src: string; alt: string; loading?: "lazy" | "eager"; sizes?: string }) => (
    <img data-product-image="true" src={src} alt={alt} loading={loading} sizes={sizes} />
  ),
}));

import CartLineItem from "./CartLineItem";

describe("CartLineItem", () => {
  it("shows the server-quoted product saving on the matching cart line", () => {
    const markup = renderToStaticMarkup(
      <CartLineItem
        line={{ productId: "product-1", productSlug: "sample", title: "گیاه", variantId: "variant-1",
          sku: "SKU-1", priceModel: "fixed", qty: 2, unitPriceBase: 1000 }}
        quotedPrice={{ variantId: "variant-1", base: 2000, total: 1500 }}
      />,
    );
    expect(markup).toContain("۱٬۵۰۰ تومان");
    expect(markup).toContain("۲٬۰۰۰ تومان");
  });

  it("keeps cart information readable while using a lazy optimized thumbnail", () => {
    const markup = renderToStaticMarkup(
      <CartLineItem
        line={{
          productId: "product-1",
          productSlug: "sample",
          title: "روغن گیاهی نمونه",
          variantId: "variant-1",
          sku: "SKU-1",
          priceModel: "fixed",
          qty: 1,
          unitPriceBase: 120000,
          mediaThumbId: "thumb-1",
          attributesSummary: "۶۰ میلی‌لیتر",
        }}
      />,
    );

    expect(markup).toContain("روغن گیاهی نمونه");
    expect(markup).toContain('href="/product/sample"');
    expect(markup).toContain("افزایش تعداد");
    expect(markup).toContain("حذف روغن گیاهی نمونه");
    expect(markup).toContain("ذخیره روغن گیاهی نمونه برای بعد");
    expect(markup).toContain('data-product-image="true"');
    expect(markup).toContain('loading="lazy"');
    expect(markup).toContain('sizes="(max-width: 600px) 72px, 92px"');
  });
});
