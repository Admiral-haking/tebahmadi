"use client";

import Link from "next/link";
import { Button } from "@mui/material";
import { useAuth, useLoginDialog } from "@/auth";
import { BrandIcon } from "@/components/brand-icons";

export default function MobileAccountEntry() {
    const { user, status } = useAuth();
    const { openLogin } = useLoginDialog();
    const common = {
        size: "small" as const,
        className: "teb-mobile-header__account",
        sx: { minWidth: 0, flexShrink: 0, gap: 0.6, whiteSpace: "nowrap" },
    };
    const icon = <BrandIcon name="account" size={18} />;
    if (status === "loading" || status === "idle") {
        return <Button {...common} disabled aria-label="در حال بررسی حساب">{icon}<span className="teb-mobile-header__account-label">حساب</span></Button>;
    }

    return user ? (
        <Button {...common} component={Link} href="/orders" variant="outlined" aria-label="حساب من">{icon}<span className="teb-mobile-header__account-label">حساب من</span></Button>
    ) : (
        <Button {...common} onClick={() => openLogin()} variant="contained" aria-label="ورود به حساب">{icon}<span className="teb-mobile-header__account-label">ورود</span></Button>
    );
}
