import { DarkTheme, Stack, ThemeProvider } from "expo-router";
import { useEffect } from "react";
import { LogBox } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { setAudioModeAsync } from "expo-audio";
import * as SplashScreen from "expo-splash-screen";

import { YoutubeSiteHost } from "@/src/components/youtube-site-host";
import { prepareYoutubeSite, prewarmYoutubeSite } from "@/src/youtube-site-store";
import { YOUTUBE_CHROME_BG } from "@/src/youtube-immersive-layout";
import { colors } from "@/src/theme";
import { duration, nav, useReduceMotion } from "@/src/theme/motion";
import { PrivacyLockGate } from "@/src/zuvia/privacy-lock";
import { initAds } from "@/src/zuvia/ads-runtime";
import { useAdFree, useHydrated } from "@/src/zuvia/entitlement";
import { startStore } from "@/src/zuvia/iap-service";

// Plain black native splash, hidden at once: Zuvia's start page is the first thing on screen.
SplashScreen.setOptions({ duration: 1, fade: true });

const navTheme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.surface, card: colors.surface } };

LogBox.ignoreAllLogs(true);

const solid = { contentStyle: { backgroundColor: colors.surface } } as const;

// Monetisation start-up. Remove Ads users never see a consent form or an ATT prompt: ads (and their consent) start only for free users,
// and only after the saved Ad Free status has been read.
function Monetization() {
  const adFree = useAdFree();
  const hydrated = useHydrated();
  useEffect(() => {
    void startStore();
  }, []);
  useEffect(() => {
    if (hydrated && !adFree) void initAds();
  }, [hydrated, adFree]);
  return null;
}

export default function RootLayout() {
  const reduce = useReduceMotion();
  // One place to apply Reduce Motion: every transition becomes a short fade.
  const o = (preset: object, extra: object = {}) => ({ headerShown: false, ...preset, ...(reduce ? nav.reduced : {}), ...extra });

  useEffect(() => {
    // Playback audio session: audio keeps playing with the screen locked and with the silent switch on.
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "doNotMix" }).catch(() => {});
    // YouTube stack: prepare the saved session, then pre-warm the two persistent pages so YouTube opens fast.
    prepareYoutubeSite();
    prewarmYoutubeSite();
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.surface }}>
        <ThemeProvider value={navTheme}>
          <StatusBar style="light" />
          <PrivacyLockGate>
            <Stack screenOptions={{ headerShown: false, ...solid }}>
              <Stack.Screen name="index" options={o(nav.fade, solid)} />
              <Stack.Screen name="youtube" options={o(nav.fade, { animationDuration: duration.fast, gestureEnabled: false, fullScreenGestureEnabled: false, contentStyle: { backgroundColor: YOUTUBE_CHROME_BG } })} />
              <Stack.Screen name="browser" options={o(nav.modal, { gestureEnabled: false, fullScreenGestureEnabled: false, ...solid })} />
              <Stack.Screen name="bookmarks" options={o(nav.push, solid)} />
              <Stack.Screen name="history" options={o(nav.push, solid)} />
              <Stack.Screen name="files" options={o(nav.push, solid)} />
              <Stack.Screen name="settings" options={o(nav.push, solid)} />
              <Stack.Screen name="account" options={o(nav.push, solid)} />
              <Stack.Screen name="setting/[page]" options={o(nav.push, solid)} />
              <Stack.Screen name="info/[slug]" options={o(nav.push, solid)} />
            </Stack>
            {/* After {children}: the YouTube pages are siblings of the stack, never inside a screen (the persistent-host layout contract). */}
            <YoutubeSiteHost />
            <Monetization />
          </PrivacyLockGate>
        </ThemeProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}
