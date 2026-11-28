// Tiny external-store helpers (React useSyncExternalStore), in-memory or persisted to AsyncStorage as JSON.
import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type Store<T> = {
  get: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  subscribe: (fn: () => void) => () => void;
  use: () => T;
};

export function createStore<T>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  const get = () => state;
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  return {
    get,
    subscribe,
    set(next) {
      const v = typeof next === "function" ? (next as (p: T) => T)(state) : next;
      if (v === state) return;
      state = v;
      listeners.forEach((l) => l());
    },
    use: () => useSyncExternalStore(subscribe, get, get),
  };
}

/** A store that loads once from AsyncStorage and writes back on every change. Bad stored data goes through `normalize`. */
export function createPersistedStore<T>(key: string, initial: T, normalize: (raw: unknown) => T): Store<T> & { ready: Promise<void> } {
  const store = createStore<T>(initial);
  let hydrated = false;
  const ready = AsyncStorage.getItem(key)
    .then((raw) => {
      if (raw) {
        try {
          store.set(normalize(JSON.parse(raw)));
        } catch {}
      }
    })
    .catch(() => {})
    .finally(() => {
      hydrated = true;
    });
  const set = store.set;
  store.set = (next) => {
    set(next);
    if (hydrated) AsyncStorage.setItem(key, JSON.stringify(store.get())).catch(() => {});
    else void ready.then(() => AsyncStorage.setItem(key, JSON.stringify(store.get())).catch(() => {}));
  };
  return Object.assign(store, { ready });
}
