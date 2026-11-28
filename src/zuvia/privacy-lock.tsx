// Privacy Lock: when on (Settings > Privacy), Zuvia asks for Face ID / the device passcode on launch and every time it comes
// back from the background. Uses expo-local-authentication. The lock screen covers everything, including the YouTube page.
import * as LocalAuthentication from "expo-local-authentication";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/src/theme";
import { setAdLocked } from "./ads-runtime";
import { useSettings } from "./stores";

export function PrivacyLockGate({ children }: { children: ReactNode }) {
  const { privacyLock } = useSettings();
  const [locked, setLocked] = useState(privacyLock);
  const asking = useRef(false);
  useEffect(() => setAdLocked(privacyLock && locked), [privacyLock, locked]);

  const unlock = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      const res = await LocalAuthentication.authenticateAsync({ promptMessage: "Unlock Zuvia", disableDeviceFallback: false });
      if (res.success) setLocked(false);
    } catch {
      // stay locked
    } finally {
      asking.current = false;
    }
  }, []);

  // Turning the lock on from Settings does not lock the screen you are looking at; turning it off unlocks.
  useEffect(() => {
    if (!privacyLock) setLocked(false);
  }, [privacyLock]);

  useEffect(() => {
    if (privacyLock && locked) void unlock();
  }, [privacyLock, locked, unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "background" && privacyLock) setLocked(true);
    });
    return () => sub.remove();
  }, [privacyLock]);

  return (
    <View style={{ flex: 1 }}>
      {children}
      {privacyLock && locked ? (
        <View style={styles.cover} testID="privacy-lock-cover" accessibilityViewIsModal>
          <Text style={styles.title}>Zuvia is locked</Text>
          <Pressable accessibilityRole="button" onPress={unlock} style={styles.btn} testID="privacy-lock-unlock">
            <Text style={styles.btnText}>Unlock</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill as object, backgroundColor: "#000", alignItems: "center", justifyContent: "center", gap: 18, zIndex: 9999 },
  title: { color: "#fff", fontSize: 20, fontWeight: "600" },
  btn: { backgroundColor: colors.brand, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 24 },
  btnText: { color: colors.onBrand, fontSize: 16, fontWeight: "700" },
});
