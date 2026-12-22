"use client";

import { useState } from "react";
import Link from "next/link";
import { Box, Container, IconButton, Stack, Typography } from "@mui/material";
import { Leaf, X } from "lucide-react";
import { TEB_COLORS } from "@/theme/tokens";

export type AnnouncementBarProps = {
    message?: string;
    href?: string;
    ctaLabel?: string;
};

function StoreOrnament() {
    return (
        <Box className="teb-announcement__ornament" component="span" aria-hidden="true">
            <Leaf size={24} color="#e6be73" />
        </Box>
    );
}

export function AnnouncementBar({
    message = "پیشنهادهای تازه طب احمدی را از دست ندهید",
    href = "/store",
    ctaLabel = "دیدن محصولات",
}: AnnouncementBarProps) {
    const [dismissed, setDismissed] = useState(false);

    if (dismissed) return null;

    return (
        <Box
            className="teb-announcement"
            role="region"
            aria-label="اطلاعیه فروشگاه"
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
                        <StoreOrnament />
                        <Box className="teb-announcement__copy">
                            <Typography component="span" className="teb-announcement__eyebrow">
                                طب احمدی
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
