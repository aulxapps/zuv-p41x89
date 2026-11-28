import Ionicons from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/src/theme";
import { displayHost } from "@/src/zuvia/omnibox-core.ts";
import { openUrl } from "@/src/zuvia/open-url";
import { deleteBookmark, renameBookmarkTo, useBookmarks } from "@/src/zuvia/stores";
import { EmptyState, ScreenHeader, screenStyles } from "@/src/zuvia/ui";

export default function Bookmarks() {
  const router = useRouter();
  const list = useBookmarks();
  return (
    <View style={screenStyles.screen}>
      <ScreenHeader title="Bookmarks" />
      {list.length === 0 ? (
        <EmptyState icon="bookmark-outline" title="No bookmarks yet" hint="Tap the bookmark icon in the browser to save a page." />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(b) => b.id}
          contentContainerStyle={{ padding: 16, gap: 8 }}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.title}
              onPress={() => openUrl(router, item.url)}
              onLongPress={() =>
                Alert.prompt?.("Rename bookmark", undefined, (t) => renameBookmarkTo(item.id, t ?? ""), "plain-text", item.title)
              }
              style={styles.row}
            >
              <Ionicons name="bookmark" size={18} color={colors.brand} />
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {displayHost(item.url)}
                </Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${item.title}`} hitSlop={10} onPress={() => deleteBookmark(item.id)}>
                <Ionicons name="trash-outline" size={20} color={colors.muted} />
              </Pressable>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#1C1C1E", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  title: { color: "#fff", fontSize: 16 },
  sub: { color: colors.muted, fontSize: 13, marginTop: 2 },
});
