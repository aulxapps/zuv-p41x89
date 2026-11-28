// Zuvia settings model: defaults and validation. Pure; stores.ts persists it. Sections mirror mock/settings.png.
import type { FilterLevel } from "./content-filter-core.ts";

export type HomePage = "start" | "google" | "custom";
export type Language = "system" | "en" | "hi" | "pa";

export type Settings = {
  homePage: HomePage;
  customHomeUrl: string;
  language: Language;
  keepHistory: boolean; // Privacy > Browsing History
  privacyLock: boolean; // Privacy > Privacy Lock (Face ID / passcode on launch and return)
  contentFilter: FilterLevel; // Privacy > Content Filters
  darkTheme: true; // Appearance > Dark Theme (v1 is dark only)
  appIcon: "default"; // Appearance > App Icons (alternate icons come later)
  sleepTimerMin: number; // Video Player > Sleep Timer (default length; 0 = Off)
};

export const DEFAULT_SETTINGS: Settings = {
  homePage: "start",
  customHomeUrl: "",
  language: "system",
  keepHistory: true,
  privacyLock: false,
  contentFilter: "off",
  darkTheme: true,
  appIcon: "default",
  sleepTimerMin: 0,
};

export const LANGUAGE_LABEL: Record<Language, string> = { system: "System", en: "English", hi: "हिन्दी", pa: "ਪੰਜਾਬੀ" };
export const HOME_LABEL: Record<HomePage, string> = { start: "Start Page", google: "Google", custom: "Custom" };

const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const custom = typeof r.customHomeUrl === "string" && /^https?:\/\/[^\s/]+/i.test(r.customHomeUrl.trim()) ? r.customHomeUrl.trim() : "";
  let homePage = oneOf(r.homePage, ["start", "google", "custom"] as const, d.homePage);
  if (homePage === "custom" && !custom) homePage = "start";
  const mins = Number(r.sleepTimerMin);
  return {
    homePage,
    customHomeUrl: custom,
    language: oneOf(r.language, ["system", "en", "hi", "pa"] as const, d.language),
    keepHistory: typeof r.keepHistory === "boolean" ? r.keepHistory : d.keepHistory,
    privacyLock: typeof r.privacyLock === "boolean" ? r.privacyLock : d.privacyLock,
    contentFilter: oneOf(r.contentFilter, ["off", "adult"] as const, d.contentFilter),
    darkTheme: true,
    appIcon: "default",
    sleepTimerMin: Number.isFinite(mins) && mins >= 0 && mins <= 360 ? Math.round(mins) : d.sleepTimerMin,
  };
}

/** The page "Home" opens: null = Zuvia's start page. */
export function homeUrl(s: Settings): string | null {
  if (s.homePage === "google") return "https://www.google.com";
  if (s.homePage === "custom" && s.customHomeUrl) return s.customHomeUrl;
  return null;
}
