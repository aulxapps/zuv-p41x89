// Plain information pages: Tutorials, FAQ, Release Notes. Text only (no remote content).
import { useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { colors } from "@/src/theme";
import { INFO_PAGES } from "@/src/zuvia/info-pages";
import { ScreenHeader, screenStyles } from "@/src/zuvia/ui";

export default function Info() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const page = INFO_PAGES[slug ?? ""];
  return (
    <View style={screenStyles.screen}>
      <ScreenHeader title={page?.title ?? "Zuvia"} />
      <ScrollView contentContainerStyle={screenStyles.scroll}>
        {page ? (
          page.items.map((it) => (
            <View key={it.heading} style={styles.item}>
              <Text style={styles.heading}>{it.heading}</Text>
              <Text style={styles.body}>{it.body}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.body}>This page does not exist.</Text>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { marginTop: 18, backgroundColor: "#1C1C1E", borderRadius: 14, padding: 14 },
  heading: { color: "#fff", fontSize: 16, fontWeight: "600" },
  body: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 6 },
});
