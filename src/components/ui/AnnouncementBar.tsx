"use client";

import { useState } from "react";
import Link from "next/link";
import { Box, Container, IconButton, Stack, Typography } from "@mui/material";
import { X } from "lucide-react";
import { TEB_COLORS } from "@/theme/tokens";

export type AnnouncementBarProps = {
    message?: string;
    href?: string;
    ctaLabel?: string;
};

function BotanicalMark() {
    return (
        <Box className="teb-announcement__ornament" component="span" aria-hidden="true">
            <svg viewBox="0 0 48 62" focusable="false">
                <defs>
                    <linearGradient id="teb-announcement-leaf" x1="0" y1="0" x2="1" y2="1">
                        <stop stopColor="#f5dda0" />
                        <stop offset="1" stopColor="#b88736" />
                    </linearGradient>
                </defs>
                <path d="M24 56V28" fill="none" stroke="url(#teb-announcement-leaf)" strokeLinecap="round" strokeWidth="2.2" />
                <path d="M24 43C12 43 8 35 9 25c9 0 15 5 15 14m0-7c0-11 6-17 16-18 1 10-4 18-16 20" fill="none" stroke="url(#teb-announcement-leaf)" strokeLinejoin="round" strokeWidth="2" />
                <path d="m15 29 9 12m10-15-10 12" fill="none" stroke="#f4f3e5" strokeLinecap="round" strokeWidth="1.2" />
            </svg>
        </Box>
    );
}

export function AnnouncementBar({
    message = "محصولات طبیعی و منتخب طب احمدی را ببینید",
    href = "/store",
    ctaLabel = "دیدن محصولات",
}: AnnouncementBarProps) {
    const [dismissed, setDismissed] = useState(false);

    if (dismissed) return null;

    return (
        <Box
            className="teb-announcement"
            role="region"
            aria-label="اطلاعیه فروشگاه طب احمدی"
            sx={{
                bgcolor: "#193d2e",
                color: "#FFFFFF",
                borderBottom: `1px solid ${TEB_COLORS.gold}`,
            }}
        >
            <Container className="teb-announcement__container" maxWidth="lg" sx={{ px: { xs: 1.5, sm: 2.5 } }}>
                <Stack
                    className="teb-announcement__inner"
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    gap={{ xs: 0.75, sm: 1.5 }}
                    sx={{ minHeight: { xs: 54, sm: 58 }, py: 0.5 }}
                >
                    <Stack
                        className="teb-announcement__content"
                        dir="rtl"
                        direction="row"
                        alignItems="center"
                        justifyContent="flex-start"
                        gap={{ xs: 1, sm: 1.5 }}
                        sx={{ flex: 1, minWidth: 0 }}
                    >
                        <BotanicalMark />
                        <Box className="teb-announcement__copy">
                            <Typography component="span" className="teb-announcement__eyebrow">
                                پیشنهادهای تازه طب احمدی
                            </Typography>
                            <Typography
                                className="teb-announcement__text"
                                variant="caption"
                                sx={{ fontSize: { xs: "11px", sm: "12.5px" }, fontWeight: 500, color: "#F4F3E5" }}
                            >
                                {message}
                            </Typography>
                        </Box>
                        {href && (
                            <Box
                                component={Link}
                                className="teb-announcement__link"
                                href={href}
                                sx={{
                                    fontSize: "12px",
                                    fontWeight: 700,
                                    color: "#193d2e",
                                    bgcolor: TEB_COLORS.gold,
                                    borderRadius: "8px",
                                    px: 1.5,
                                    py: 0.7,
                                    flexShrink: 0,
                                    minHeight: 36,
                                    alignItems: "center",
                                    transition: "background-color 160ms ease, transform 160ms ease",
                                    "&:hover": { bgcolor: "#dec27d", transform: "translateY(-1px)" },
                                    "&:focus-visible": { outline: "2px solid #fff", outlineOffset: 3 },
                                }}
                            >
                                {ctaLabel}
                            </Box>
                        )}
                    </Stack>

                    <IconButton
                        className="teb-announcement__close"
                        size="small"
                        onClick={() => setDismissed(true)}
                        aria-label="بستن اعلان"
                        sx={{
                            color: "rgba(255,255,255,0.78)",
                            width: 32,
                            height: 32,
                            flexShrink: 0,
                            "&:hover": { color: "#FFFFFF", bgcolor: "rgba(255,255,255,0.12)" },
                            "&:focus-visible": { outline: "2px solid #f5dda0", outlineOffset: 1 },
                        }}
                    >
                        <X size={15} />
                    </IconButton>
                </Stack>
            </Container>
        </Box>
    );
}
