// Zuvia's persisted state: settings, bookmarks, history. Pure rules live in the *-core.ts files.
import { createPersistedStore, createStore } from "./store-kit";
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from "./settings-core.ts";
import { addBookmark, normalizeBookmarks, removeBookmark, renameBookmark, type Bookmark } from "./bookmarks-core.ts";
import { clearHistory, normalizeHistory, recordVisit, removeEntry, type HistoryEntry } from "./history-core.ts";
import { initialTabs, type TabsState } from "./tabs-core.ts";

export const settingsStore = createPersistedStore<Settings>("zuvia_settings_v1", DEFAULT_SETTINGS, normalizeSettings);
export const bookmarksStore = createPersistedStore<Bookmark[]>("zuvia_bookmarks_v1", [], normalizeBookmarks);
export const historyStore = createPersistedStore<HistoryEntry[]>("zuvia_history_v1", [], normalizeHistory);

/** Open browser tabs: kept in memory while the app runs, so going back to the start page does not lose them. */
export const tabsStore = createStore<TabsState>(initialTabs(""));

export const useSettings = () => settingsStore.use();
export const useBookmarks = () => bookmarksStore.use();
export const useHistory = () => historyStore.use();

export function updateSettings(patch: Partial<Settings>) {
  settingsStore.set((s) => normalizeSettings({ ...s, ...patch }));
}

export function saveBookmark(input: { title: string; url: string }) {
  bookmarksStore.set((l) => addBookmark(l, input, Date.now()));
}
export function deleteBookmark(id: string) {
  bookmarksStore.set((l) => removeBookmark(l, id));
}
export function renameBookmarkTo(id: string, title: string) {
  bookmarksStore.set((l) => renameBookmark(l, id, title));
}

/** Respects Settings > Privacy > Browsing History. */
export function recordPageVisit(url: string, title: string) {
  const enabled = settingsStore.get().keepHistory;
  historyStore.set((l) => recordVisit(l, { url, title }, { enabled, now: Date.now() }));
}
export function deleteHistoryEntry(id: string) {
  historyStore.set((l) => removeEntry(l, id));
}
export function wipeHistory() {
  historyStore.set(clearHistory());
}

// ---- Wall tiles (start page) ----
import { defaultWall, normalizeWall, type WallEntry } from "./wall-core.ts";
import { NO_ENTITLEMENT, normalizeEntitlement, type Entitlement } from "./products-core.ts";

export const wallStore = createPersistedStore<WallEntry[]>("zuvia_wall_v1", defaultWall(), normalizeWall);
export const useWall = () => wallStore.use();

// ---- Ad Free status (last answer from StoreKit, refreshed on launch and when the app returns to the foreground) ----
export const entitlementStore = createPersistedStore<Entitlement>("zuvia_entitlement_v1", NO_ENTITLEMENT, normalizeEntitlement);
