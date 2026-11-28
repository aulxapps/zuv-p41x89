// CarVee motion system — one calm, unhurried vocabulary for every transition, reveal and press in the app.
// Rules: durations 320–450 ms for anything that moves a screen, gentle ease-out curves, springs with no bounce,
// everything driven by Reanimated worklets (UI thread) or native transitions. Nothing here is flashy on purpose.
import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { Easing } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

export const duration = {
  press: 140, // finger down / up feedback
  fast: 220, // small fades, reduce-motion fades
  base: 360, // reveals, sheets, most things
  calm: 420, // stack screens, modal slides
  slow: 600, // welcome → paywall → app hand-offs, splash
  image: 300, // thumbnails and hero images fading in
  shimmer: 1500, // one skeleton sweep
} as const;

// Ease-out-expo-ish: quick to start, long soft landing. The default for anything that arrives.
export const easeCalm = Easing.bezier(0.22, 1, 0.36, 1);
// Symmetric, for things that leave and return (indicators, glows).
export const easeSoft = Easing.bezier(0.45, 0, 0.2, 1);

// Critically damped springs (damping ratio ≈ 1): they glide and settle, never overshoot.
export const spring = {
  soft: { damping: 28, stiffness: 220, mass: 0.9, overshootClamping: true },
  press: { damping: 26, stiffness: 320, mass: 0.6, overshootClamping: true },
} as const;

export const timing = {
  calm: { duration: duration.calm, easing: easeCalm },
  base: { duration: duration.base, easing: easeCalm },
  fast: { duration: duration.fast, easing: easeCalm },
  soft: { duration: duration.base, easing: easeSoft },
} as const;

// Content reveals: opacity + a small rise, staggered.
export const reveal = {
  rise: 10, // px (8–12)
  step: 55, // ms between items
  maxSteps: 8, // items past the first screenful are not delayed, so scrolling never feels slow
  duration: duration.base,
} as const;

export const pressScale = { card: 0.97, button: 0.97, icon: 0.92 } as const;

// Only the first screenful is staggered; anything further down (scrolled into view later) just fades in at once.
export function staggerDelay(index: number, base = 0) {
  return base + (index >= 0 && index < reveal.maxSteps ? index * reveal.step : 0);
}

// Backdrop behind sheets and dialogs: blurred and dimmed.
export const backdrop = { blur: 28, dim: "rgba(2,4,8,0.55)" } as const;

// Navigation presets for expo-router / native-stack (react-native-screens). `bg` sits under every transition so a
// screen change can never flash white.
export const nav = {
  // Push: a soft fade with a slight rise. The edge-swipe back gesture keeps working.
  push: { animation: "fade_from_bottom", animationDuration: duration.calm, gestureEnabled: true },
  // Root hand-offs (welcome → paywall → app): a long, quiet crossfade.
  handoff: { animation: "fade", animationDuration: duration.slow, gestureEnabled: false },
  // Plain fade for lighter screens.
  fade: { animation: "fade", animationDuration: duration.calm, gestureEnabled: true },
  // Full-screen modals (player, browser): slide up.
  modal: { animation: "slide_from_bottom", animationDuration: duration.calm, gestureEnabled: true },
  // Route sheets (sign-in): the screen itself is transparent; it fades in over the dimmed, blurred previous screen.
  sheet: { animation: "fade", animationDuration: duration.base, gestureEnabled: false },
  // Reduce Motion: every transition is a short, plain fade.
  reduced: { animation: "fade", animationDuration: duration.fast },
} as const;

// Reduce Motion (iOS Settings › Accessibility › Motion). Live: follows the setting while the app is open.
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(!!v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (v) => setReduce(!!v));
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

// Light haptics — gentle "selection" ticks and a soft tap; never on web, never throws.
export const haptic = {
  select() {
    if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
  },
  soft() {
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
  },
};
