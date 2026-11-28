import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const KEY = "aptv_session_token";

export const tokenStore = {
  async get(): Promise<string | null> {
    try {
      if (Platform.OS === "web") {
        return typeof window !== "undefined" ? window.localStorage.getItem(KEY) : null;
      }
      return await SecureStore.getItemAsync(KEY);
    } catch {
      return null;
    }
  },
  async set(token: string) {
    if (Platform.OS === "web") {
      window.localStorage.setItem(KEY, token);
    } else {
      await SecureStore.setItemAsync(KEY, token);
    }
  },
  async clear() {
    if (Platform.OS === "web") {
      window.localStorage.removeItem(KEY);
    } else {
      await SecureStore.deleteItemAsync(KEY);
    }
  },
};
