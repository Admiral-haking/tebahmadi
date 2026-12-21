import type { Appearance } from "./appearance-schema";
export type { Appearance } from "./appearance-schema";
export const defaultAppearance: Appearance = {
  accent: "#E6BE73", background: "#10182B", surface: "#8B1028", text: "#FFF4DD",
  onAccent: "#341524", motion: true, audioEnabled: false, volume: 35,
};
export function appearanceStyle(appearance: Appearance = defaultAppearance) {
  return {
    "--yalda-accent": appearance.accent, "--yalda-background": appearance.background,
    "--yalda-surface": appearance.surface, "--yalda-text": appearance.text,
    "--yalda-on-accent": appearance.onAccent,
  };
}

function luminance(hex: string) {
  const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function appearanceReadable(a: Appearance = defaultAppearance) {
  return contrast(a.text, a.background) >= 4.5 && contrast(a.text, a.surface) >= 4.5 &&
    contrast(a.accent, a.background) >= 3 && contrast(a.accent, a.surface) >= 3 &&
    contrast(a.onAccent, a.accent) >= 4.5;
}
