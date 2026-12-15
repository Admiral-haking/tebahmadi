"use client";

import { createTheme, SupportedColorScheme } from "@mui/material";
import colorSchemes from "./schema";
import localFont from "next/font/local";
import { TEB_COLORS, TEB_FONT_SIZES, TEB_RADII, TEB_SPACING_BASE } from "./tokens";
import { panelSurface } from "./design-system";

export { TEB_COLORS, TEB_FONT_SIZES, TEB_RADII, TEB_SPACING_BASE } from "./tokens";

export const defaultFont = localFont({
    variable: "--font-default",
    display: "swap",
    src: [
        { path: "../../public/fonts/Peyda-Regular.woff2", weight: "400", style: "normal" },
        { path: "../../public/fonts/Peyda-Medium.woff2", weight: "500", style: "normal" },
        { path: "../../public/fonts/Peyda-SemiBold.woff2", weight: "600", style: "normal" },
        { path: "../../public/fonts/Peyda-Bold.woff2", weight: "700", style: "normal" },
    ],
    preload: true,
    fallback: ["tahoma", "helvetica", "arial", "sans-serif"],
});

const useCreateTheme = (defaultColorScheme: SupportedColorScheme = "light") =>
    createTheme({
        cssVariables: {
            colorSchemeSelector: "class",
        },
        direction: "rtl",
        spacing: TEB_SPACING_BASE,
        colorSchemes,
        defaultColorScheme,
        shape: {
            // MUI numeric borderRadius values are multiplied by this base.
            // A compact base keeps `sx={{ borderRadius: 4 }}` rectangular
            // instead of turning ordinary panels into pills.
            borderRadius: 4,
        },
        typography: {
            fontFamily: defaultFont.style.fontFamily,
            h1: {
                fontSize: `${TEB_FONT_SIZES["4xl"]}px`,
                fontWeight: 700,
                lineHeight: 1.25,
                letterSpacing: "-0.01em",
            },
            h2: {
                fontSize: `${TEB_FONT_SIZES["3xl"]}px`,
                fontWeight: 700,
                lineHeight: 1.3,
            },
            h3: {
                fontSize: `${TEB_FONT_SIZES["2xl"]}px`,
                fontWeight: 700,
                lineHeight: 1.35,
            },
            h4: {
                fontSize: `${TEB_FONT_SIZES.xl}px`,
                fontWeight: 700,
                lineHeight: 1.4,
            },
            h5: {
                fontSize: `${TEB_FONT_SIZES.lg}px`,
                fontWeight: 600,
                lineHeight: 1.45,
            },
            h6: {
                fontSize: `${TEB_FONT_SIZES.base}px`,
                fontWeight: 600,
                lineHeight: 1.5,
            },
            body1: {
                fontSize: `${TEB_FONT_SIZES.base}px`,
                lineHeight: 1.7,
            },
            body2: {
                fontSize: `${TEB_FONT_SIZES.sm}px`,
                lineHeight: 1.65,
            },
            caption: {
                fontSize: `${TEB_FONT_SIZES.xs}px`,
                lineHeight: 1.5,
            },
            button: {
                fontSize: `${TEB_FONT_SIZES.sm}px`,
                fontWeight: 600,
                textTransform: "none",
            },
        },
        components: {
            MuiCssBaseline: {
                styleOverrides: () => ({
                    html: {
                        overflowX: "clip",
                        backgroundColor: TEB_COLORS.background,
                        WebkitTextSizeAdjust: "100%",
                    },
                    body: {
                        WebkitFontSmoothing: "antialiased",
                        MozOsxFontSmoothing: "grayscale",
                        margin: 0,
                        padding: 0,
                        backgroundColor: TEB_COLORS.background,
                        color: TEB_COLORS.textPrimary,
                        overflowX: "clip",
                        minWidth: 320,
                        fontFeatureSettings: '"tnum" on',
                        backgroundImage: "radial-gradient(ellipse at 95% 0%, rgba(181,205,177,.20), transparent 38rem)",
                        backgroundAttachment: "scroll",
                    },
                    "*, *::before, *::after": { boxSizing: "border-box" },
                    "button, input, select, textarea": { fontFamily: "inherit" },
                    "input, textarea, select": { minWidth: 0 },
                    "@media (max-width: 899px)": {
                        "input, textarea, select": { fontSize: "16px" },
                        ".MuiContainer-root": { paddingInline: "16px" },
                        ".MuiDialog-paper": { margin: "12px", width: "calc(100% - 24px)", maxHeight: "calc(100dvh - 24px)" },
                        ".MuiTableContainer-root": { maxWidth: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch" },
                    },
                    a: {
                        color: "inherit",
                        textDecoration: "none",
                    },
                    ":focus-visible": {
                        outline: `2px solid ${TEB_COLORS.primary}`,
                        outlineOffset: "2px",
                    },
                    "@media (prefers-reduced-motion: reduce)": {
                        "*, *::before, *::after": {
                            animationDuration: "0.01ms !important",
                            animationIterationCount: "1 !important",
                            transitionDuration: "0.01ms !important",
                            scrollBehavior: "auto !important",
                        },
                    },
                    "*": {
                        scrollbarWidth: "thin",
                        scrollbarColor: `${TEB_COLORS.border} ${TEB_COLORS.background}`,
                    },
                    "*::-webkit-scrollbar": { width: "6px", height: "6px" },
                    "*::-webkit-scrollbar-track": { background: TEB_COLORS.background },
                    "*::-webkit-scrollbar-thumb": {
                        backgroundColor: TEB_COLORS.border,
                        borderRadius: "9999px",
                    },
                    "img, video": {
                        maxWidth: "100%",
                        height: "auto",
                    },
                    iframe: {
                        maxWidth: "100%",
                    },
                }),
            },
            MuiContainer: {
                defaultProps: {
                    disableGutters: false,
                },
            },
            MuiButton: {
                defaultProps: {
                    disableElevation: true,
                },
                styleOverrides: {
                    root: {
                        borderRadius: 12,
                        minHeight: 44,
                        paddingInline: 20,
                        fontWeight: 600,
                        textTransform: "none",
                        transition: "background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease",
                        "&:focus-visible": { outline: `2px solid ${TEB_COLORS.primary}`, outlineOffset: 3 },
                    },
                    sizeSmall: {
                        minHeight: 42,
                        paddingInline: 14,
                        fontSize: `${TEB_FONT_SIZES.xs}px`,
                    },
                    sizeLarge: {
                        minHeight: 48,
                        paddingInline: 28,
                        fontSize: `${TEB_FONT_SIZES.base}px`,
                    },
                    containedPrimary: {
                        backgroundColor: TEB_COLORS.primary,
                        color: "#FFFFFF",
                        "&:hover": {
                            backgroundColor: TEB_COLORS.primaryDark,
                        },
                    },
                    outlinedPrimary: {
                        borderColor: TEB_COLORS.border,
                        color: TEB_COLORS.primary,
                        "&:hover": {
                            borderColor: TEB_COLORS.primary,
                            backgroundColor: TEB_COLORS.softSurface,
                        },
                    },
                },
            },
            MuiCard: {
                defaultProps: {
                    elevation: 0,
                },
                styleOverrides: {
                    root: {
                        ...panelSurface,
                        borderRadius: 18,
                    },
                },
            },
            MuiPaper: {
                styleOverrides: {
                    elevation1: { ...panelSurface, borderRadius: 16 },
                    elevation2: { ...panelSurface, borderRadius: 18 },
                    outlined: {
                        borderColor: "rgba(112,137,113,.25)",
                    },
                },
            },
            MuiOutlinedInput: {
                styleOverrides: {
                    root: {
                        minHeight: 48,
                        borderRadius: 12,
                        backgroundColor: "rgba(255,255,255,.92)",
                        "&.MuiInputBase-multiline": {
                            minHeight: 112,
                            alignItems: "flex-start",
                        },
                        "& .MuiOutlinedInput-notchedOutline": {
                            borderColor: TEB_COLORS.border,
                        },
                        "&:hover .MuiOutlinedInput-notchedOutline": {
                            borderColor: TEB_COLORS.primary,
                        },
                        "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                            borderColor: TEB_COLORS.primary,
                            borderWidth: "1.5px",
                        },
                    },
                    input: {
                        fontSize: 16,
                        lineHeight: 1.5,
                        "&::placeholder": {
                            opacity: 0.8,
                        },
                    },
                },
            },
            MuiInputBase: {
                styleOverrides: {
                    root: {
                        fontSize: 16,
                        lineHeight: 1.5,
                    },
                },
            },
            MuiInputLabel: {
                styleOverrides: {
                    root: {
                        fontSize: 14,
                        lineHeight: 1.5,
                    },
                },
            },
            MuiFormHelperText: {
                styleOverrides: {
                    root: {
                        marginInline: 2,
                        fontSize: 13,
                        lineHeight: 1.5,
                    },
                },
            },
            MuiIconButton: {
                styleOverrides: {
                    root: {
                        minWidth: 44,
                        minHeight: 44,
                    },
                    sizeSmall: {
                        minWidth: 40,
                        minHeight: 40,
                    },
                },
            },
            MuiPaginationItem: {
                styleOverrides: {
                    root: {
                        minWidth: 40,
                        minHeight: 40,
                    },
                },
            },
            MuiChip: {
                styleOverrides: {
                    root: {
                        borderRadius: TEB_RADII.pill,
                        fontWeight: 500,
                    },
                },
            },
            MuiDrawer: {
                styleOverrides: {
                    paper: {
                        backgroundColor: "#fbfcf9",
                        borderColor: TEB_COLORS.border,
                    },
                },
            },
            MuiDialog: {
                styleOverrides: {
                    paper: {
                        ...panelSurface,
                        borderRadius: 20,
                        border: `1px solid ${TEB_COLORS.border}`,
                    },
                },
            },
            MuiDivider: {
                styleOverrides: {
                    root: {
                        borderColor: TEB_COLORS.border,
                    },
                },
            },
            MuiTableHead: {
                styleOverrides: {
                    root: {
                        "& th": {
                            backgroundColor: TEB_COLORS.softSurface,
                            color: TEB_COLORS.textPrimary,
                            fontWeight: 700,
                            borderBottomColor: TEB_COLORS.border,
                        },
                    },
                },
            },
        },
    });

export default useCreateTheme;
