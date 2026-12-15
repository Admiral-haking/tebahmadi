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
        startIcon: <BrandIcon name="account" size={17} />,
        sx: { minHeight: 40, px: 1.25, flexShrink: 0, borderRadius: "12px", fontSize: 13 },
    };

    if (status === "loading" || status === "idle") {
        return <Button {...common} disabled aria-label="در حال بررسی حساب">حساب</Button>;
    }

    return user ? (
        <Button {...common} component={Link} href="/orders" variant="outlined">حساب من</Button>
    ) : (
        <Button {...common} onClick={() => openLogin()} variant="contained">ورود</Button>
    );
}
