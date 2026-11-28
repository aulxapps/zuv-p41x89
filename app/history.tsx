import Ionicons from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { Alert, Pressable, SectionList, StyleSheet, Text, View } from "react-native";

import { colors } from "@/src/theme";
import { groupByDay } from "@/src/zuvia/history-core.ts";
import { displayHost } from "@/src/zuvia/omnibox-core.ts";
import { openUrl } from "@/src/zuvia/open-url";
import { deleteHistoryEntry, useHistory, useSettings, wipeHistory } from "@/src/zuvia/stores";
import { EmptyState, ScreenHeader, screenStyles } from "@/src/zuvia/ui";

export default function History() {
  const router = useRouter();
  const list = useHistory();
  const { keepHistory } = useSettings();
  const groups = useMemo(() => groupByDay(list, Date.now(), -new Date().getTimezoneOffset()), [list]);
  const clear = () =>
    Alert.alert("Clear history?", "This removes the pages Zuvia remembers. YouTube keeps its own watch history inside YouTube.", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear", style: "destructive", onPress: wipeHistory },
    ]);
  return (
    <View style={screenStyles.screen}>
      <ScreenHeader
        title="History"
        right={
          list.length ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear history" hitSlop={10} onPress={clear}>
              <Text style={{ color: colors.brand, fontSize: 16 }}>Clear</Text>
            </Pressable>
          ) : undefined
        }
      />
      {list.length === 0 ? (
        <EmptyState icon="time-outline" title="No history" hint={keepHistory ? "Pages you visit will show up here." : "Browsing History is turned off in Settings."} />
      ) : (
        <SectionList
          sections={groups.map((g) => ({ title: g.label, data: g.entries }))}
          keyExtractor={(e) => e.id}
          contentContainerStyle={{ padding: 16 }}
          renderSectionHeader={({ section }) => <Text style={styles.head}>{section.title}</Text>}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" accessibilityLabel={item.title} onPress={() => openUrl(router, item.url)} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {displayHost(item.url)}
                </Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Remove" hitSlop={10} onPress={() => deleteHistoryEntry(item.id)}>
                <Ionicons name="close" size={18} color={colors.muted} />
              </Pressable>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { color: colors.muted, fontSize: 13, fontWeight: "600", marginTop: 14, marginBottom: 6, marginLeft: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#1C1C1E", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 6 },
  title: { color: "#fff", fontSize: 15 },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
});
