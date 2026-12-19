"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useCart } from "@/components/cart/useCart";
import { BrandIcon } from "@/components/brand-icons";
import { formatFaNumber } from "@/lib/format";

export default function CartButton() {
    const { itemsCount } = useCart();
    const [mounted, setMounted] = useState(false);

    // The cart is restored from local storage in the browser. Keep the server
    // and first client render identical while leaving the link usable.
    useEffect(() => setMounted(true), []);
    const count = mounted ? itemsCount : 0;

    return (
        <Link
            href="/cart"
            className="teb-header-action teb-desktop-cart"
            aria-label={count > 0 ? `سبد خرید، ${formatFaNumber(count)} کالا` : "سبد خرید"}
            title="سبد خرید"
        >
            <span className="teb-header-action__icon">
                <BrandIcon name="cart" size={21} />
                {count > 0 && <span className="teb-header-cart-count" aria-hidden="true">{count > 99 ? "۹۹+" : formatFaNumber(count)}</span>}
            </span>
            <span className="teb-header-action__label teb-header-action__label--wide">سبد خرید</span>
        </Link>
    );
}
