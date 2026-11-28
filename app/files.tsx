// Files: Zuvia's own folder. Import from the Files app or the Photos library, open with the system preview, delete. Downloads from web pages
// land here too (browser.tsx). YouTube and streaming-service media is refused by files-core.isDownloadAllowed.
import Ionicons from "@react-native-vector-icons/ionicons";
import { useCallback, useEffect, useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/src/theme";
import { fileKind, formatBytes, sortFiles, type SortKey } from "@/src/zuvia/files-core.ts";
import { deleteStoredFile, listFiles, pickAndImport, pickPhotosAndImport, previewStoredFile, type StoredFile } from "@/src/zuvia/files-store";
import { EmptyState, ScreenHeader, screenStyles } from "@/src/zuvia/ui";

const ICON = { video: "film-outline", audio: "musical-notes-outline", image: "image-outline", document: "document-text-outline", other: "document-outline" } as const;
const SORTS: SortKey[] = ["date", "name", "size"];

export default function Files() {
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [sort, setSort] = useState<SortKey>("date");
  const refresh = useCallback(() => setFiles(listFiles()), []);
  useEffect(refresh, [refresh]);

  const importFrom = async (pick: () => Promise<StoredFile[]>) => {
    try {
      await pick();
    } catch {
      Alert.alert("Could not import", "Zuvia could not read that file.");
    }
    refresh();
  };
  const add = () =>
    Alert.alert("Add to Files", undefined, [
      { text: "Photos", onPress: () => importFrom(pickPhotosAndImport) },
      { text: "Files app", onPress: () => importFrom(pickAndImport) },
      { text: "Cancel", style: "cancel" },
    ]);
  const remove = (f: StoredFile) =>
    Alert.alert(`Delete ${f.name}?`, undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deleteStoredFile(f.uri);
          refresh();
        },
      },
    ]);

  return (
    <View style={screenStyles.screen}>
      <ScreenHeader
        title="Files"
        right={
          <Pressable testID="files-add" accessibilityRole="button" accessibilityLabel="Add files" hitSlop={10} onPress={add}>
            <Ionicons name="add-circle-outline" size={26} color={colors.brand} />
          </Pressable>
        }
      />
      {files.length === 0 ? (
        <EmptyState icon="folder-open-outline" title="No files yet" hint="Tap + to add photos and videos from Photos, or files from the Files app. Files you download from web pages are saved here." />
      ) : (
        <>
          <View style={styles.sorts}>
            {SORTS.map((k) => (
              <Pressable key={k} accessibilityRole="button" onPress={() => setSort(k)} style={[styles.chip, sort === k && { backgroundColor: colors.brand }]}>
                <Text style={{ color: sort === k ? colors.onBrand : "#fff", fontSize: 13 }}>{k[0].toUpperCase() + k.slice(1)}</Text>
              </Pressable>
            ))}
          </View>
          <FlatList
            data={sortFiles(files, sort)}
            keyExtractor={(f) => f.uri}
            contentContainerStyle={{ padding: 16, gap: 8 }}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" accessibilityLabel={item.name} onPress={() => previewStoredFile(item.uri)} onLongPress={() => remove(item)} style={styles.row}>
                <Ionicons name={ICON[fileKind(item.name)]} size={22} color={colors.brand} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.title} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.sub}>{formatBytes(item.size)}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${item.name}`} hitSlop={10} onPress={() => remove(item)}>
                  <Ionicons name="trash-outline" size={20} color={colors.muted} />
                </Pressable>
              </Pressable>
            )}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sorts: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 4 },
  chip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, backgroundColor: "#1C1C1E" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#1C1C1E", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  title: { color: "#fff", fontSize: 15 },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
});
