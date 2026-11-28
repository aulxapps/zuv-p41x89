// Zuvia start page: logo, search bar, Most Visited row, the tile wall (add / edit / reorder / remove your own tiles),
// Bookmarks / History / Files / Settings, a banner and a native ad for free users, and the bottom bar.
import Ionicons from "@react-native-vector-icons/ionicons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/src/theme";
import { AdBanner, AdNative } from "@/src/zuvia/ads";
import { maybeShowInterstitial, setAdSurface } from "@/src/zuvia/ads-runtime";
import { openDestination, openUrl } from "@/src/zuvia/open-url";
import { resolveOmnibox } from "@/src/zuvia/omnibox-core.ts";
import { homeUrl } from "@/src/zuvia/settings-core.ts";
import { settingsStore, tabsStore, useHistory, useSettings, useWall, wallStore } from "@/src/zuvia/stores";
import { TileEditor, type TileDraft } from "@/src/zuvia/tile-editor";
import { RoundButton } from "@/src/zuvia/ui";
import { WallTileFace } from "@/src/zuvia/wall-tile";
import { TILE_ERRORS, addCustomTile, editCustomTile, moveWallEntry, mostVisited, normalizeWall, defaultWall, removeWallEntry, resolveWallEntry, colorFor, type ResolvedTile } from "@/src/zuvia/wall-core.ts";

const SHORTCUTS = [
  { id: "bookmarks", label: "Bookmarks", icon: "bookmark", route: "/bookmarks" },
  { id: "history", label: "History", icon: "time", route: "/history" },
  { id: "files", label: "Files", icon: "folder", route: "/files" },
  { id: "settings", label: "Settings", icon: "settings", route: "/settings" },
] as const;

type Editing = { id: string | null; draft: TileDraft } | null;

export default function StartPage() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  useSettings();
  const tabsState = tabsStore.use();
  const wall = useWall();
  const history = useHistory();
  const hasPage = tabsState.tabs.some((t) => t.url);
  const [query, setQuery] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => setAdSurface("start"), []));

  const tiles = useMemo(() => wall.map(resolveWallEntry).filter((t): t is ResolvedTile => !!t), [wall]);
  const visited = useMemo(() => mostVisited(history, 4), [history]);

  // Settings > General > Home Page: "Google" or a custom page opens once on launch instead of the start page.
  useEffect(() => {
    let done = false;
    settingsStore.ready.then(() => {
      if (done) return;
      const url = homeUrl(settingsStore.get());
      if (url && !tabsStore.get().tabs.some((t) => t.url)) openUrl(router, url);
    });
    return () => {
      done = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = () => {
    const r = resolveOmnibox(query);
    if (!r) return;
    setQuery("");
    openUrl(router, r.url);
  };

  const onTile = (t: ResolvedTile) => {
    if (editMode) {
      if (!t.builtin) {
        const e = wall.find((x) => x.id === t.id);
        if (e?.kind === "custom") {
          setError(null);
          setEditing({ id: t.id, draft: { label: e.label, address: e.url, color: e.color } });
        }
      }
      return;
    }
    openDestination(router, t.destination, t.url);
  };

  const save = (d: TileDraft) => {
    const input = { label: d.label, address: d.address, color: d.color };
    const res = editing?.id ? editCustomTile(wall, editing.id, input) : addCustomTile(wall, input);
    if (!res.ok) {
      setError(TILE_ERRORS[res.error]);
      return;
    }
    wallStore.set(res.list);
    setEditing(null);
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 20 }]}>
        <Image source={require("@/assets/images/zuvia-logo.png")} style={styles.logo} contentFit="contain" accessibilityLabel="Zuvia" />

        <View style={styles.searchRow}>
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput
              testID="start-search"
              style={styles.input}
              value={query}
              onChangeText={setQuery}
              placeholder="Search or enter website"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="web-search"
              returnKeyType="go"
              onSubmitEditing={submit}
              clearButtonMode="while-editing"
            />
          </View>
          <RoundButton testID="start-go" icon="arrow-forward" label="Go" onPress={submit} primary />
        </View>

        {visited.length ? (
          <View style={styles.block} testID="most-visited">
            <Text style={styles.blockTitle}>Most Visited</Text>
            <View style={styles.visitedRow}>
              {visited.map((v) => (
                <Pressable key={v.host} accessibilityRole="button" accessibilityLabel={v.host} onPress={() => openUrl(router, v.url)} style={styles.visited}>
                  <WallTileFace letter={v.letter} color={v.color} size={58} radius={18} />
                  <Text style={styles.visitedLabel} numberOfLines={1}>
                    {v.host}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.block}>
          <View style={styles.blockHead}>
            <Text style={styles.blockTitle}>Your Tiles</Text>
            <Pressable testID="wall-edit" accessibilityRole="button" accessibilityLabel={editMode ? "Done editing tiles" : "Edit tiles"} hitSlop={10} onPress={() => setEditMode((v) => !v)}>
              <Text style={styles.edit}>{editMode ? "Done" : "Edit"}</Text>
            </Pressable>
          </View>
          <View style={styles.wall}>
            {tiles.map((t, i) => (
              <View key={t.id} style={styles.cell}>
                <Pressable testID={`tile-${t.id}`} accessibilityRole="button" accessibilityLabel={t.label} accessibilityHint={editMode ? (t.builtin ? undefined : "Edit this tile") : t.hint ?? undefined} onPress={() => onTile(t)} style={({ pressed }) => pressed && { opacity: 0.65 }}>
                  <WallTileFace letter={t.letter} color={t.color} />
                  {editMode ? (
                    <Pressable testID={`tile-remove-${t.id}`} accessibilityRole="button" accessibilityLabel={`Remove ${t.label}`} hitSlop={8} onPress={() => wallStore.set((l) => removeWallEntry(l, t.id))} style={styles.badge}>
                      <Ionicons name="remove" size={18} color="#fff" />
                    </Pressable>
                  ) : null}
                </Pressable>
                <Text style={styles.tileLabel} numberOfLines={2}>
                  {t.label}
                </Text>
                {editMode ? (
                  <View style={styles.arrows}>
                    <Pressable testID={`tile-left-${t.id}`} accessibilityRole="button" accessibilityLabel={`Move ${t.label} earlier`} disabled={i === 0} hitSlop={8} onPress={() => wallStore.set((l) => moveWallEntry(l, t.id, -1))} style={[styles.arrow, i === 0 && { opacity: 0.25 }]}>
                      <Ionicons name="chevron-back" size={16} color="#fff" />
                    </Pressable>
                    <Pressable testID={`tile-right-${t.id}`} accessibilityRole="button" accessibilityLabel={`Move ${t.label} later`} disabled={i === tiles.length - 1} hitSlop={8} onPress={() => wallStore.set((l) => moveWallEntry(l, t.id, 1))} style={[styles.arrow, i === tiles.length - 1 && { opacity: 0.25 }]}>
                      <Ionicons name="chevron-forward" size={16} color="#fff" />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
            <View style={styles.cell}>
              <Pressable
                testID="tile-add"
                accessibilityRole="button"
                accessibilityLabel="Add tile"
                onPress={() => {
                  setError(null);
                  setEditing({ id: null, draft: { label: "", address: "", color: colorFor(String(wall.length)) } });
                }}
                style={({ pressed }) => [styles.addTile, pressed && { opacity: 0.65 }]}
              >
                <Ionicons name="add" size={36} color={colors.brand} />
              </Pressable>
              <Text style={styles.tileLabel}>Add</Text>
            </View>
          </View>
          {editMode ? (
            <Pressable accessibilityRole="button" onPress={() => wallStore.set(normalizeWall(defaultWall()))} style={{ alignSelf: "center", marginTop: 6 }}>
              <Text style={styles.reset}>Reset to default tiles</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.shortcuts}>
          {SHORTCUTS.map((sc) => (
            <Pressable key={sc.id} testID={`shortcut-${sc.id}`} accessibilityRole="button" accessibilityLabel={sc.label} onPress={() => router.push(sc.route)} style={({ pressed }) => [styles.shortcut, pressed && { opacity: 0.6 }]}>
              <Ionicons name={sc.icon} size={18} color={colors.brand} />
              <Text style={styles.shortcutLabel}>{sc.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Free users only; renders nothing for Remove Ads, before consent, or while the YouTube page is up. */}
        <View style={{ alignSelf: "stretch", marginTop: 18 }}>
          <AdNative placement="start-native" surface="start" />
        </View>
      </ScrollView>

      <AdBanner placement="start-banner" surface="start" />
      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
        <RoundButton testID="start-back" icon="chevron-back" label="Back to browser" disabled={!hasPage} onPress={() => router.push({ pathname: "/browser", params: {} })} />
        <RoundButton testID="start-tabs" icon="copy-outline" label="Tabs" onPress={() => router.push({ pathname: "/browser", params: { tabs: "1" } })} />
        <RoundButton testID="start-menu" icon="menu" label="Settings" onPress={() => router.push("/settings")} />
      </View>

      <TileEditor visible={!!editing} title={editing?.id ? "Edit Tile" : "Add Tile"} initial={editing?.draft ?? { label: "", address: "", color: colors.brand }} error={error} onCancel={() => setEditing(null)} onSave={save} onDelete={editing?.id ? () => {
        wallStore.set((l) => removeWallEntry(l, editing.id!));
        setEditing(null);
      } : undefined} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  scroll: { paddingHorizontal: 20, paddingBottom: 16, alignItems: "center" },
  logo: { width: 150, height: 122, marginBottom: 16 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "stretch" },
  search: { flex: 1, height: 52, borderRadius: 26, backgroundColor: "#1C1C1E", flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 10 },
  input: { flex: 1, color: "#fff", fontSize: 16 },
  block: { alignSelf: "stretch", marginTop: 22 },
  blockHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  blockTitle: { color: "#fff", fontSize: 17, fontWeight: "700", marginBottom: 10 },
  edit: { color: colors.brand, fontSize: 16, fontWeight: "600", marginBottom: 10 },
  reset: { color: colors.muted, fontSize: 13 },
  visitedRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4 },
  visited: { width: 74, alignItems: "center" },
  visitedLabel: { color: "#A7A7AD", fontSize: 11, marginTop: 6 },
  wall: { flexDirection: "row", flexWrap: "wrap", rowGap: 16 },
  cell: { width: "33.333%", alignItems: "center" },
  tileLabel: { color: "#C9C9CF", fontSize: 13, marginTop: 7, textAlign: "center", fontWeight: "500" },
  badge: { position: "absolute", top: -6, left: -6, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.error, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#000" },
  arrows: { flexDirection: "row", gap: 10, marginTop: 6 },
  arrow: { width: 30, height: 24, borderRadius: 12, backgroundColor: "#2A2A2E", alignItems: "center", justifyContent: "center" },
  addTile: { width: 96, height: 96, borderRadius: 27, borderWidth: 2, borderStyle: "dashed", borderColor: "rgba(126,196,124,0.5)", alignItems: "center", justifyContent: "center" },
  shortcuts: { flexDirection: "row", alignSelf: "stretch", gap: 8, marginTop: 26 },
  shortcut: { flex: 1, height: 62, borderRadius: 14, backgroundColor: "#141416", alignItems: "center", justifyContent: "center", gap: 6 },
  shortcutLabel: { color: "#A7A7AD", fontSize: 11 },
  bottom: { flexDirection: "row", justifyContent: "center", gap: 32, paddingTop: 8 },
});
