import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ status: "loading", itemsCount: 0 }));

vi.mock("@/auth", () => ({
  useAuth: () => ({ user: null, status: state.status, setUser: vi.fn(), logout: vi.fn() }),
  useLoginDialog: () => ({ openLogin: vi.fn() }),
}));
vi.mock("@/components/cart/useCart", () => ({ useCart: () => ({ itemsCount: state.itemsCount }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./profile-form", () => ({ default: () => null }));

import CartButton from "./cart-button";
import UserButton from "./user-button";
import StorefrontSearch from "./storefront-search";

describe("storefront header actions", () => {
  it("renders a usable, labelled cart link on the server", () => {
    state.itemsCount = 0;
    const markup = renderToStaticMarkup(<CartButton />);

    expect(markup).toContain('href="/cart"');
    expect(markup).toContain("سبد خرید");
    expect(markup).toContain("<svg");
    expect(markup).not.toContain("cart-placeholder");
  });

  it("keeps the account action visible while the session is being checked", () => {
    state.status = "loading";
    const markup = renderToStaticMarkup(<UserButton />);

    expect(markup).toContain("حساب کاربری");
    expect(markup).toContain("<button");
    expect(markup).not.toContain("progressbar");
  });

  it("labels the guest action as sign in and registration", () => {
    state.status = "unauthenticated";
    const markup = renderToStaticMarkup(<UserButton />);

    expect(markup).toContain("ورود / ثبت‌نام");
    expect(markup).toContain("<svg");
  });

  it("provides a labelled GET search form for each header", () => {
    const markup = renderToStaticMarkup(<StorefrontSearch id="mobile-product-search" />);

    expect(markup).toContain('role="search"');
    expect(markup).toContain('action="/search"');
    expect(markup).toContain('name="q"');
    expect(markup).toContain('for="mobile-product-search"');
    expect(markup).toContain('type="submit"');
  });
});
