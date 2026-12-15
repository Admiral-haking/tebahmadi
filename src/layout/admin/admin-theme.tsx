"use client";

import { useMemo, type ReactNode } from "react";
import { ThemeProvider, createTheme, useTheme } from "@mui/material/styles";
import { TEB_COLORS, TEB_RADII } from "@/theme/tokens";
import { panelSurface } from "@/theme/design-system";

export default function AdminTheme({ children }: { children: ReactNode }) {
    const parent = useTheme();

    const theme = useMemo(
        () =>
            createTheme(parent, {
                components: {
                    MuiPaper: {
                        styleOverrides: {
                            root: {
                                "&.MuiPaper-elevation0": {
                                    borderColor: TEB_COLORS.border,
                                },
                            },
                        },
                    },
                    MuiCard: {
                        defaultProps: { elevation: 0 },
                        styleOverrides: {
                            root: {
                                ...panelSurface,
                                borderRadius: 18,
                            },
                        },
                    },
                    MuiButton: {
                        defaultProps: { disableElevation: true },
                        styleOverrides: {
                            root: {
                                borderRadius: 12,
                                minHeight: 44,
                                textTransform: "none",
                                fontWeight: 600,
                            },
                        },
                    },
                    MuiChip: {
                        styleOverrides: {
                            root: {
                                borderRadius: TEB_RADII.pill,
                                fontWeight: 600,
                            },
                        },
                    },
                    MuiTableHead: {
                        styleOverrides: {
                            root: {
                                "& th": {
                                    fontWeight: 700,
                                    backgroundColor: TEB_COLORS.softSurface,
                                    color: TEB_COLORS.textPrimary,
                                },
                            },
                        },
                    },
                    MuiTableCell: {
                        styleOverrides: {
                            root: { padding: "12px 14px", borderColor: "rgba(112,137,113,.18)" },
                            head: { fontWeight: 700 },
                        },
                    },
                },
            }),
        [parent],
    );

    return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}
