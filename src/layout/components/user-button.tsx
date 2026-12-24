"use client";

import { JSX, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
    Avatar,
    Box,
    Button,
    Divider,
    Drawer,
    IconButton,
    Stack,
    Typography,
} from "@mui/material";
import { X } from "lucide-react";
import { useAuth, useLoginDialog } from "@/auth";
import type { AuthUser } from "@/auth";
import { TEB_COLORS } from "@/theme/tokens";
import { BrandIcon } from "@/components/brand-icons";

const ProfileForm = dynamic(() => import("./profile-form"), {
    ssr: false,
    loading: () => <span role="status">در حال آماده‌سازی پروفایل…</span>,
});

function hasElevatedRole(user: AuthUser | null | undefined): boolean {
    if (!user?.roles?.length) {
        return false;
    }
    return user.roles.some((role) => role !== "customer");
}

function avatarSource(user: AuthUser): string | undefined {
    const thumbId = user.avatar?.thumbId;
    if (typeof thumbId !== "string") {
        return undefined;
    }

    const value = thumbId.trim();
    return value && !/^(?:undefined|null)$/i.test(value) ? `/api/media/${value}` : undefined;
}

export default function UserButton(): JSX.Element {
    const { user, status, setUser, logout } = useAuth();
    const { openLogin } = useLoginDialog();
    const [open, setOpen] = useState(false);
    const [pendingAction, setPendingAction] = useState(false);
    const checking = status === "loading" || status === "idle";

    useEffect(() => {
        if (!pendingAction || checking) return;
        setPendingAction(false);
        if (user) setOpen(true);
        else openLogin();
    }, [pendingAction, checking, user, openLogin]);

    const handleAccountClick = () => {
        if (checking) setPendingAction(true);
        else if (user) setOpen(true);
        else openLogin();
    };

    const displayName = useMemo(() => {
        if (!user) return "";
        const full = `${user.fname ?? ""} ${user.lname ?? ""}`.trim();
        return full || user.phone || "حساب کاربری";
    }, [user]);

    const initials = useMemo(() => {
        if (!user) return null;
        const candidate = `${user.fname ?? ""} ${user.lname ?? ""}`.trim();
        if (candidate) return candidate.charAt(0).toUpperCase();
        return null;
    }, [user]);

    if (!user || checking) {
        return (
            <button
                type="button"
                className="teb-header-action teb-header-action--account teb-desktop-account"
                onClick={handleAccountClick}
                aria-label={checking ? "حساب کاربری" : "ورود یا ثبت‌نام با شماره همراه"}
                aria-haspopup="dialog"
            >
                <span className="teb-header-action__icon"><BrandIcon name="account" size={21} /></span>
                <span className="teb-header-action__label">{checking ? "حساب کاربری" : "ورود / ثبت‌نام"}</span>
            </button>
        );
    }

    return (
        <>
            <button
                type="button"
                className="teb-header-action teb-header-action--account teb-desktop-account"
                onClick={handleAccountClick}
                aria-label="حساب کاربری"
                aria-haspopup="dialog"
                aria-expanded={open}
            >
                <span className="teb-header-action__icon">
                    <Avatar
                        alt={displayName}
                        src={avatarSource(user)}
                        sx={{
                            width: 28,
                            height: 28,
                            bgcolor: TEB_COLORS.primary,
                            color: "#FFFFFF",
                            fontSize: "12px",
                            fontWeight: 700,
                        }}
                    >
                        {initials ?? <BrandIcon name="account" size={15} />}
                    </Avatar>
                </span>
                <span className="teb-header-action__label">
                    {displayName}
                </span>
            </button>

            <Drawer
                anchor="right"
                open={open}
                onClose={() => setOpen(false)}
                PaperProps={{
                    sx: {
                        width: { xs: "90vw", sm: 380 },
                        maxWidth: "100vw",
                        bgcolor: TEB_COLORS.background,
                    },
                }}
            >
                <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{
                        px: 2.5,
                        py: 2,
                        bgcolor: TEB_COLORS.surface,
                        borderBottom: `1px solid ${TEB_COLORS.border}`,
                    }}
                >
                    <Typography variant="h6" fontWeight={700}>
                        حساب کاربری
                    </Typography>
                    <IconButton onClick={() => setOpen(false)} aria-label="بستن پنل حساب کاربری">
                        <X size={20} />
                    </IconButton>
                </Stack>

                <Box sx={{ p: 2.5, overflowY: "auto", flex: 1 }}>
                    <Stack
                        spacing={0.5}
                        sx={{
                            p: 2,
                            mb: 2.5,
                            borderRadius: "10px",
                            bgcolor: TEB_COLORS.softSurface,
                            border: `1px solid ${TEB_COLORS.border}`,
                        }}
                    >
                        <Typography variant="subtitle1" fontWeight={700}>
                            {`${user.fname ?? ""} ${user.lname ?? ""}`.trim() || "کاربر طب احمدی"}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ direction: "ltr", textAlign: "right" }}>
                            {user.phone}
                        </Typography>
                    </Stack>

                    {open && <ProfileForm user={user} onSuccess={setUser} />}

                    <Divider sx={{ my: 2.5 }} />

                    <Stack spacing={1.25} onClick={() => setOpen(false)}>
                        <Button
                            component={Link}
                            href="/orders"
                            variant="contained"
                            fullWidth
                            startIcon={<BrandIcon name="orders" size={17} />}
                        >
                            سفارش‌های من
                        </Button>
                        {hasElevatedRole(user) && (
                            <Button
                                component="a"
                                href="/admin"
                                variant="outlined"
                                fullWidth
                                startIcon={<BrandIcon name="authenticity" size={17} />}
                            >
                                پنل مدیریت فروشگاه
                            </Button>
                        )}
                        <Button
                            onClick={() => logout()}
                            variant="text"
                            color="error"
                            fullWidth
                            startIcon={<BrandIcon name="logout" size={17} />}
                            sx={{ color: TEB_COLORS.error }}
                        >
                            خروج از حساب کاربری
                        </Button>
                    </Stack>
                </Box>
            </Drawer>
        </>
    );
}
