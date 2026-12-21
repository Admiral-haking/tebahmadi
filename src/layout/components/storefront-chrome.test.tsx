import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AnnouncementBar, MobileBottomNav } from "./storefront-chrome";
import { AnnouncementBar as LiveAnnouncementBar } from "@/components/ui/AnnouncementBar";
import { criticalLayoutCss } from "../critical-layout-css";

describe("storefront chrome", () => {
  it("renders a useful announcement with a store call to action", () => {
    const markup = renderToStaticMarkup(<AnnouncementBar />);

    expect(markup).toContain("پیشنهادهای تازه طب احمدی");
    expect(markup).toContain('href="/store"');
    expect(markup).toContain("teb-announcement");
  });

  it("keeps the active announcement markup covered by the critical stylesheet", () => {
    const markup = renderToStaticMarkup(<LiveAnnouncementBar />);

    expect(markup).toContain("teb-announcement");
    expect(markup).toContain("teb-announcement__inner");
    expect(markup).toContain("teb-announcement__close");
    expect(criticalLayoutCss).toContain(".teb-announcement__close");
  });

  it("does not advertise a seasonal campaign by default", () => {
    const markup = renderToStaticMarkup(<LiveAnnouncementBar />);
    expect(markup).not.toContain("یلدا");
  });

  it("provides the four primary mobile destinations", () => {
    const markup = renderToStaticMarkup(<MobileBottomNav />);

    expect(markup).toContain('href="/"');
    expect(markup).toContain('href="/store"');
    expect(markup).toContain('href="/cart"');
    expect(markup).toContain('href="/orders"');
  });

  it("keeps responsive header visibility safe before component styles hydrate", () => {
    expect(criticalLayoutCss).toContain(".teb-desktop-header");
    expect(criticalLayoutCss).toContain(".teb-mobile-header");
    expect(criticalLayoutCss).toContain("@media (min-width: 900px)");
    expect(criticalLayoutCss).toContain("display: none");
  });
});
