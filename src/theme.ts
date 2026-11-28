// Zuvia theme: pure black surfaces and a sage-green brand (#7EC47C) taken from the Zuvia ring.
// Values from /app/design_guidelines.json. Dark only.
import { useMemo } from "react";
import { Appearance, StyleSheet, useColorScheme } from "react-native";
import type { ImageStyle, TextStyle, ViewStyle } from "react-native";

export type ColorScheme = "light" | "dark";

const dark = {
  // Surfaces — black with a midnight-blue undertone (matches the Zuvia ring)
  surface: "#000000",
  onSurface: "#F5F7FB",
  surfaceSecondary: "#0B111B",
  onSurfaceSecondary: "#D4DAE6",
  surfaceTertiary: "#131B2A",
  onSurfaceTertiary: "#C3CBDA",
  surfaceInverse: "#F5F7FB",
  onSurfaceInverse: "#04060B",
  muted: "#8892A6",

  // Ambient cabin lighting + glass
  ambientTop: "#0A1424",
  ambientMid: "#070C16",
  glass: "rgba(255,255,255,0.06)",
  glassBorder: "rgba(255,255,255,0.10)",
  sheen: "rgba(255,255,255,0.14)",

  // Brand — electric blue from the logo
  brand: "#7EC47C",
  onBrand: "#08100A",
  brandPrimary: "#7EC47C",
  onBrandPrimary: "#08100A",
  brandSecondary: "#5FA95E",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "rgba(126, 196, 124, 0.16)",
  onBrandTertiary: "#C2DBC1",
  brandGlow: "rgba(126, 196, 124, 0.40)", // shadow / halo colour for primary actions
  brandBright: "#A6DBA4", // highlight end of brand gradients

  // Status
  success: "#32D74B",
  onSuccess: "#000000",
  warning: "#FFD60A",
  onWarning: "#000000",
  error: "#FF453A",
  onError: "#FFFFFF",
  info: "#0A84FF",
  onInfo: "#FFFFFF",

  // Lines
  border: "#1B2434",
  borderStrong: "#2A3448",
  divider: "#111826",
  hairline: "rgba(255,255,255,0.08)",

  // Cool silver accent (key names kept from the earlier theme)
  gold: "#A9B9D4",
  goldBright: "#FFFFFF",
  goldDeep: "#7C8AA3",

  // Champagne: used ONLY as a hairline / small-detail accent (rules, selected-plan edge, badge, eyebrow dot).
  // Never as a fill behind text, never for buttons: the brand stays electric blue + cool silver.
  champagne: "#D8C7A1",
  champagneDeep: "#B9A67C",
  champagneHairline: "rgba(216,199,161,0.42)",
  champagneFaint: "rgba(216,199,161,0.16)",
};

export type ThemeColors = typeof dark;

export const defaultScheme = "dark" satisfies ColorScheme;

export const themes: { light?: ThemeColors; dark: ThemeColors } = { dark };

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, "2xl": 32, "3xl": 48 };
export const radius = { sm: 6, md: 12, lg: 20, xl: 28, pill: 999 };
export const typography = {
  display: "Geist",
  text: "Geist",
  sizes: { sm: 12, base: 14, lg: 16, xl: 20, "2xl": 24, "3xl": 32, "4xl": 44 },
};

// Type scale: ready-made text styles so headings, labels and body copy look the same on every screen.
// Luxury scale: tighter tracking on large type, open tracking on small caps, regular body weight, one eyebrow style.
export const type = {
  display: { fontSize: 40, lineHeight: 44, fontWeight: "600", letterSpacing: -1.2 },
  title: { fontSize: 30, lineHeight: 36, fontWeight: "600", letterSpacing: -0.8 },
  headline: { fontSize: 20, lineHeight: 26, fontWeight: "600", letterSpacing: -0.3 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "400", letterSpacing: 0.1 },
  callout: { fontSize: 14, lineHeight: 20, fontWeight: "500", letterSpacing: 0.05 },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: "400", letterSpacing: 0.15 },
  eyebrow: { fontSize: 11, lineHeight: 14, fontWeight: "600", letterSpacing: 2.8 },
} as const satisfies Record<string, TextStyle>;

// Elevation: two soft, low-opacity shadows (deep and wide, never harsh) shared by cards and floating controls.
export const elevation = {
  card: { shadowColor: "#000000", shadowOpacity: 0.28, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 6 },
  float: { shadowColor: "#000000", shadowOpacity: 0.4, shadowRadius: 32, shadowOffset: { width: 0, height: 18 }, elevation: 10 },
} as const satisfies Record<string, ViewStyle>;

// Soft electric-blue halo used on primary buttons and the selected plan.
export const glow = {
  shadowColor: "#2F8CFF",
  shadowOpacity: 0.32,
  shadowRadius: 22,
  shadowOffset: { width: 0, height: 8 },
  elevation: 8,
} as const satisfies ViewStyle;

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "unspecified");
}

// Force dark everywhere
setColorScheme?.("dark");

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  // Always dark — ignore system
  return { scheme: "dark", colors: themes.dark };
}

export const colors = themes.dark;

// Shape accepted by StyleSheet.create (RN 0.88 no longer exports StyleSheet.NamedStyles).
type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

export function makeStyles<T extends NamedStyles<T>>(factory: (colors: ThemeColors) => T): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}
