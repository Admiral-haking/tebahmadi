import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));

import DesktopMenu from "./desktop-menu";

describe("storefront information navigation", () => {
  it("provides a named navigation region and all information links", () => {
    navigation.pathname = "/";
    const markup = renderToStaticMarkup(<DesktopMenu />);

    expect(markup).toContain('aria-label="اطلاعات فروشگاه"');
    for (const href of ["/blog", "/page/about", "/page/licenses", "/page/contact"]) {
      expect(markup).toContain(`href="${href}"`);
    }
    expect(markup).not.toContain('aria-current="page"');
  });

  it("marks the active section on both its landing page and nested pages", () => {
    for (const pathname of ["/blog", "/blog/example"]) {
      navigation.pathname = pathname;
      const markup = renderToStaticMarkup(<DesktopMenu />);

      expect(markup).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/blog"/);
      expect((markup.match(/aria-current="page"/g) ?? []).length).toBe(1);
    }
  });

  it("does not mark similarly prefixed routes as active", () => {
    navigation.pathname = "/blogger";
    expect(renderToStaticMarkup(<DesktopMenu />)).not.toContain('aria-current="page"');
  });
});
