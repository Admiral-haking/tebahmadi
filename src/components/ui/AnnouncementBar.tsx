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

function YaldaPomegranate() {
    return (
        <Box className="teb-announcement__ornament" component="span" aria-hidden="true">
            <svg viewBox="0 0 48 62" focusable="false">
                <defs>
                    <linearGradient id="teb-yalda-gold" x1="0" y1="0" x2="1" y2="1">
                        <stop stopColor="#f5dda0" />
                        <stop offset="1" stopColor="#b88736" />
                    </linearGradient>
                    <radialGradient id="teb-yalda-pomegranate" cx="30%" cy="22%" r="80%">
                        <stop stopColor="#ff8a86" />
                        <stop offset=".48" stopColor="#c93f4b" />
                        <stop offset="1" stopColor="#7d2031" />
                    </radialGradient>
                </defs>
                <path d="M24 1v7m0 0c-3.1 0-3.1 5.4 0 5.4s3.1-5.4 0-5.4Z" fill="none" stroke="url(#teb-yalda-gold)" strokeWidth="1.7" />
                <path d="m24 15-3.8 5 3.8-1.6 3.8 1.6-3.8-5Z" fill="url(#teb-yalda-gold)" />
                <path d="M23.7 18.5c-10.2-.5-16.5 6.4-16.5 16.9 0 10.9 7 18.7 16.8 18.7s16.8-7.8 16.8-18.7c0-10.5-6.3-17.4-16.5-16.9Z" fill="url(#teb-yalda-pomegranate)" stroke="#f2c47a" strokeWidth="1.3" />
                <path d="M13.5 31.5c1.4-5.5 4.5-8.3 8-9.2m-8.7 14.2c-.2 6.2 2.5 10.7 6.4 12.8" fill="none" stroke="#ffd5ba" strokeLinecap="round" strokeOpacity=".78" strokeWidth="1.5" />
                <path d="M25 19c.6-5.8 4.8-8.4 10.8-8-1 5.5-4.9 8.6-10.8 8Z" fill="#6c8c58" stroke="#d5dca0" strokeWidth=".9" />
                <path d="m27 17 6.2-4.8m-3.9 3.1-.1-2m-1.4 3.1 3-.1" fill="none" stroke="#e8e4ae" strokeLinecap="round" strokeWidth=".7" />
            </svg>
        </Box>
    );
}

export function AnnouncementBar({
    message = "انتخاب‌های طبیعی طب احمدی، همراه لحظه‌های گرم یلدا",
    href = "/store",
    ctaLabel = "دیدن محصولات",
}: AnnouncementBarProps) {
    const [dismissed, setDismissed] = useState(false);

    if (dismissed) return null;

    return (
        <Box
            className="teb-announcement teb-announcement--yalda"
            role="region"
            aria-label="ویژه شب یلدا"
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
                        direction="row"
                        alignItems="center"
                        justifyContent="flex-start"
                        gap={{ xs: 1, sm: 1.5 }}
                        sx={{ flex: 1, minWidth: 0, direction: "rtl" }}
                    >
                        <YaldaPomegranate />
                        <Box className="teb-announcement__copy">
                            <Typography component="span" className="teb-announcement__eyebrow">
                                شب یلدا مبارک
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
