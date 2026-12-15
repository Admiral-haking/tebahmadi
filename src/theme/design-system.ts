export const brandTokens = {
  color: {
    primary: "#6D7D45",
    primaryDeep: "#3F4F2F",
    primarySoft: "#E6E9D6",
    accent: "#B49A68",
    accentSoft: "#F3EEDC",
    canvas: "#FBFBF8",
    surface: "#FFFFFF",
    surfaceMuted: "#F4F3E8",
    text: "#2F3428",
    textMuted: "#737968",
    border: "#E4E1CF",
    danger: "#A95750",
    success: "#6D7D45",
  },
  radius: {
    compact: 6,
    control: 10,
    card: 16,
    panel: 20,
    pill: 10,
  },
  shadow: {
    subtle: "0 1px 2px rgba(47, 52, 40, 0.03), 0 12px 30px rgba(91, 103, 58, 0.07)",
    floating: "0 18px 55px rgba(63, 79, 47, 0.13)",
  },
  typography: {
    xs: 12,
    sm: 14,
    base: 16,
    lg: 18,
    xl: 20,
    title: 24,
    display: 40,
  },
  space: (step: number) => step * 4,
} as const;

export const responsiveContainer = {
  xs: "calc(100% - 24px)",
  sm: "calc(100% - 40px)",
  lg: 1200,
} as const;

export const glassSurface = {
  backgroundColor: "rgba(255, 255, 255, 0.94)",
  "@supports (backdrop-filter: blur(1px))": {
    backgroundColor: "rgba(250, 252, 248, 0.88)",
    backdropFilter: "blur(12px) saturate(125%)",
    WebkitBackdropFilter: "blur(12px) saturate(125%)",
  },
  border: "1px solid rgba(112, 137, 113, 0.24)",
} as const;

// Opaque surfaces keep scrolling lists inexpensive. Blur is reserved for floating navigation.
export const panelSurface = {
  backgroundColor: "#ffffff",
  backgroundImage: "linear-gradient(145deg, rgba(255,255,255,.98), rgba(247,250,245,.94))",
  border: "1px solid rgba(112,137,113,.22)",
  boxShadow: "0 2px 5px rgba(32,65,46,.035), 0 12px 30px -20px rgba(32,65,46,.22)",
} as const;
