// Zuvia's in-app browser (Google, Facebook, Reddit and any typed site): address bar, tabs, back / forward, bookmark, history.
// Anything that belongs to a special service is handed off instead of loaded here:
//   YouTube  -> the YouTube stack (the pre-warmed m.youtube.com page at the root, /youtube),
//   Netflix / Kayo / Prime Video -> their official app, else Safari (DRM: never played in this WebView),
//   mailto:, tel:, App Store links -> the system.
import Ionicons from "@react-native-vector-icons/ionicons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, FlatList, Linking, Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewNavigation } from "react-native-webview";
import type { ShouldStartLoadRequest } from "react-native-webview/lib/WebViewTypes";

import { colors } from "@/src/theme";
import { AdBanner } from "@/src/zuvia/ads";
import { maybeShowInterstitial, setAdSurface } from "@/src/zuvia/ads-runtime";
import { MEDIA_WATCH_SCRIPT, pageMediaPlaying, parseMediaMessage } from "@/src/zuvia/playback-guard";
import { youtubeSiteRoute } from "@/src/youtube-session-core";
import { blockedPageHtml, isBlockedByFilter } from "@/src/zuvia/content-filter-core.ts";
import { downloadToFiles } from "@/src/zuvia/files-store";
import { openOfficialApp } from "@/src/zuvia/launch-service";
import { displayHost, isHttpUrl, resolveOmnibox } from "@/src/zuvia/omnibox-core.ts";
import { PAUSE_ALL_MEDIA_SCRIPT } from "@/src/zuvia/sleep-timer-core.ts";
import { registerPagePauser } from "@/src/zuvia/sleep-timer";
import { bookmarksStore, deleteBookmark, recordPageVisit, saveBookmark, settingsStore, tabsStore, useBookmarks } from "@/src/zuvia/stores";
import { activeTab, closeTab, newTab, selectTab, updateTab } from "@/src/zuvia/tabs-core.ts";
import { isBookmarked } from "@/src/zuvia/bookmarks-core.ts";
import { destinationFor } from "@/src/zuvia/tiles-core.ts";
import { RoundButton } from "@/src/zuvia/ui";

export default function Browser() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ url?: string; tabs?: string }>();
  const tabsState = tabsStore.use();
  const bookmarks = useBookmarks();
  const tab = activeTab(tabsState);
  const webRef = useRef<WebView<{}> | null>(null);
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [showTabs, setShowTabs] = useState(params.tabs === "1");
  const [blockedHost, setBlockedHost] = useState<string | null>(null);

  // A link opened from the start page or the home-page setting.
  useEffect(() => {
    const u = typeof params.url === "string" ? params.url : "";
    if (!u) return;
    const dest = destinationFor(u);
    if (dest.kind === "youtube") {
      router.replace(youtubeSiteRoute(u));
      return;
    }
    tabsStore.set((st) => {
      const cur = activeTab(st);
      return cur.url === u ? st : cur.url ? newTab(st, u) : updateTab(st, cur.id, { url: u });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.url]);

  useFocusEffect(useCallback(() => setAdSurface("browser"), []));
  // Not playing once this screen is gone or the tab changes: the media watcher reports again as soon as something plays.
  useEffect(() => () => pageMediaPlaying.set(false), [tab.id]);

  useEffect(() => registerPagePauser(() => webRef.current?.injectJavaScript(PAUSE_ALL_MEDIA_SCRIPT)), []);

  const goHome = useCallback(() => {
    router.replace("/");
    setTimeout(() => maybeShowInterstitial("home-return"), 500);
  }, [router]);

  /** The page asked to load `url` (typed, tapped, or redirected). Returns true when the WebView should load it. */
  const allow = useCallback(
    (req: Pick<ShouldStartLoadRequest, "url" | "isTopFrame">): boolean => {
      const url = req.url;
      if (!url || url === "about:blank" || url.startsWith("about:srcdoc") || url.startsWith("data:text/html")) return true;
      if (!isHttpUrl(url)) {
        if (req.isTopFrame !== false) void Linking.openURL(url).catch(() => {});
        return false;
      }
      if (req.isTopFrame === false) return true; // ads / embeds inside a page are not navigations
      const level = settingsStore.get().contentFilter;
      if (isBlockedByFilter(url, level)) {
        setBlockedHost(displayHost(url));
        return false;
      }
      const dest = destinationFor(url);
      if (dest.kind === "youtube") {
        router.replace(youtubeSiteRoute(url));
        return false;
      }
      if (dest.kind === "drm-app") {
        void openOfficialApp(dest.tile).then((r) => r === "failed" && Alert.alert("Could not open", `${dest.tile.label} could not be opened on this device.`));
        return false;
      }
      setBlockedHost(null);
      return true;
    },
    [router],
  );

  const onNav = useCallback(
    (nav: WebViewNavigation) => {
      setCanBack(nav.canGoBack);
      setCanForward(nav.canGoForward);
      setLoading(nav.loading);
      if (!isHttpUrl(nav.url)) return;
      const id = tabsStore.get().activeId;
      tabsStore.set((st) => updateTab(st, id, { url: nav.url, title: nav.title || "" }));
      if (!nav.loading) recordPageVisit(nav.url, nav.title || "");
    },
    [],
  );

  const submitBar = () => {
    setEditing(false);
    const r = resolveOmnibox(draft);
    if (!r) return;
    if (allow({ url: r.url, isTopFrame: true })) tabsStore.set((st) => updateTab(st, st.activeId, { url: r.url, title: "" }));
  };

  const bookmarked = !!tab.url && isBookmarked(bookmarks, tab.url);
  const toggleBookmark = () => {
    if (!tab.url) return;
    if (bookmarked) {
      const b = bookmarksStore.get().find((x) => isBookmarked([x], tab.url));
      if (b) deleteBookmark(b.id);
    } else saveBookmark({ title: tab.title, url: tab.url });
  };

  const onDownload = useCallback(async (e: { nativeEvent: { downloadUrl: string } }) => {
    const url = e.nativeEvent.downloadUrl;
    const f = await downloadToFiles(url);
    Alert.alert(f ? "Saved to Files" : "Not saved", f ? f.name : "Zuvia cannot save this file. Videos from YouTube and streaming services are not downloadable.");
  }, []);

  const source = useMemo(() => (blockedHost ? { html: blockedPageHtml(blockedHost) } : tab.url ? { uri: tab.url } : { html: "<html><body style='background:#000'></body></html>" }), [blockedHost, tab.url]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]} testID="browser-screen">
      <View style={styles.bar}>
        <Pressable testID="browser-home" accessibilityRole="button" accessibilityLabel="Start page" hitSlop={10} onPress={goHome}>
          <Ionicons name="home-outline" size={22} color={colors.brand} />
        </Pressable>
        <View style={styles.field}>
          {editing ? (
            <TextInput
              testID="browser-address"
              autoFocus
              style={styles.fieldInput}
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={submitBar}
              onBlur={() => setEditing(false)}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="web-search"
              returnKeyType="go"
              selectTextOnFocus
              placeholder="Search or enter website"
              placeholderTextColor={colors.muted}
            />
          ) : (
            <Pressable
              style={{ flex: 1 }}
              accessibilityRole="button"
              accessibilityLabel="Address"
              onPress={() => {
                setDraft(tab.url);
                setEditing(true);
              }}
            >
              <Text style={styles.fieldText} numberOfLines={1}>
                {tab.url ? displayHost(tab.url) : "Search or enter website"}
              </Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel={loading ? "Stop" : "Reload"} hitSlop={8} onPress={() => (loading ? webRef.current?.stopLoading() : webRef.current?.reload())}>
            <Ionicons name={loading ? "close" : "reload"} size={18} color={colors.muted} />
          </Pressable>
        </View>
        <Pressable testID="browser-bookmark" accessibilityRole="button" accessibilityLabel={bookmarked ? "Remove bookmark" : "Add bookmark"} hitSlop={10} onPress={toggleBookmark} disabled={!tab.url}>
          <Ionicons name={bookmarked ? "bookmark" : "bookmark-outline"} size={22} color={tab.url ? colors.brand : colors.muted} />
        </Pressable>
      </View>

      <View style={{ flex: 1 }}>
        <WebView
          key={`${tab.id}:${blockedHost ?? ""}`}
          ref={webRef}
          source={source}
          style={{ flex: 1, backgroundColor: colors.surface }}
          originWhitelist={["*"]}
          allowsBackForwardNavigationGestures
          allowsInlineMediaPlayback
          sharedCookiesEnabled
          onShouldStartLoadWithRequest={allow}
          onNavigationStateChange={onNav}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onFileDownload={onDownload}
          injectedJavaScript={MEDIA_WATCH_SCRIPT}
          onMessage={(e) => {
            const p = parseMediaMessage(e.nativeEvent.data);
            if (p !== null) pageMediaPlaying.set(p);
          }}
        />
        {showTabs ? (
          <View style={styles.tabsSheet} testID="browser-tabs">
            <FlatList
              data={tabsState.tabs}
              numColumns={2}
              keyExtractor={(t) => t.id}
              contentContainerStyle={{ padding: 16, gap: 12 }}
              columnWrapperStyle={{ gap: 12 }}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item.title || item.url || "New tab"}
                  onPress={() => {
                    tabsStore.set((st) => selectTab(st, item.id));
                    setShowTabs(false);
                  }}
                  style={[styles.tabCard, item.id === tabsState.activeId && { borderColor: colors.brand }]}
                >
                  <Text style={styles.tabTitle} numberOfLines={2}>
                    {item.title || (item.url ? displayHost(item.url) : "New Tab")}
                  </Text>
                  <Text style={styles.tabUrl} numberOfLines={1}>
                    {item.url ? displayHost(item.url) : ""}
                  </Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close tab" hitSlop={10} style={styles.tabClose} onPress={() => tabsStore.set((st) => closeTab(st, item.id))}>
                    <Ionicons name="close" size={16} color="#fff" />
                  </Pressable>
                </Pressable>
              )}
            />
            <View style={styles.tabsFooter}>
              <Pressable
                testID="browser-new-tab"
                accessibilityRole="button"
                onPress={() => {
                  tabsStore.set((st) => newTab(st, ""));
                  setShowTabs(false);
                  setDraft("");
                  setEditing(true);
                }}
              >
                <Text style={styles.link}>New Tab</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setShowTabs(false)}>
                <Text style={styles.link}>Done</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>

      <AdBanner placement="browser-banner" surface="browser" />

      <View style={[styles.toolbar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <RoundButton testID="browser-back" icon="chevron-back" label="Back" disabled={!canBack} onPress={() => webRef.current?.goBack()} />
        <RoundButton testID="browser-forward" icon="chevron-forward" label="Forward" disabled={!canForward} onPress={() => webRef.current?.goForward()} />
        <RoundButton testID="browser-share" icon="share-outline" label="Share" disabled={!tab.url} onPress={() => void Share.share({ url: tab.url, message: tab.url })} />
        <RoundButton testID="browser-tabs-button" icon="copy-outline" label="Tabs" onPress={() => setShowTabs((v) => !v)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  bar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 8 },
  field: { flex: 1, height: 40, borderRadius: 20, backgroundColor: "#1C1C1E", flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 8 },
  fieldText: { color: "#fff", fontSize: 15, textAlign: "center" },
  fieldInput: { flex: 1, color: "#fff", fontSize: 15 },
  toolbar: { flexDirection: "row", justifyContent: "space-around", paddingTop: 8, backgroundColor: colors.surface },
  tabsSheet: { ...(StyleSheet.absoluteFill as object), backgroundColor: colors.surface },
  tabCard: { flex: 1, minHeight: 100, borderRadius: 14, backgroundColor: "#1C1C1E", padding: 12, borderWidth: 2, borderColor: "transparent", justifyContent: "flex-end" },
  tabTitle: { color: "#fff", fontSize: 14, fontWeight: "600" },
  tabUrl: { color: colors.muted, fontSize: 12, marginTop: 2 },
  tabClose: { position: "absolute", top: 8, right: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  tabsFooter: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 24, paddingVertical: 14 },
  link: { color: colors.brand, fontSize: 17, fontWeight: "600" },
});
