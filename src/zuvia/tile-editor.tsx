// Add / edit a tile: name, address, colour. Preview is a coloured monogram (never a logo).
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { colors } from "@/src/theme";
import { TILE_PALETTE, colorFor, monogram } from "./wall-core.ts";
import { WallTileFace } from "./wall-tile";

export type TileDraft = { label: string; address: string; color: string };

export function TileEditor({
  visible,
  title,
  initial,
  error,
  onSave,
  onCancel,
  onDelete,
}: {
  visible: boolean;
  title: string;
  initial: TileDraft;
  error: string | null;
  onSave: (d: TileDraft) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [label, setLabel] = useState(initial.label);
  const [address, setAddress] = useState(initial.address);
  const [color, setColor] = useState(initial.color);
  const [picked, setPicked] = useState(!!initial.address);
  useEffect(() => {
    if (visible) {
      setLabel(initial.label);
      setAddress(initial.address);
      setColor(initial.color);
      setPicked(!!initial.address);
    }
  }, [visible, initial.label, initial.address, initial.color]);

  const shownColor = picked ? color : colorFor(label || address || "tile");
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <View style={styles.sheet} testID="tile-editor">
          <Text style={styles.title}>{title}</Text>
          <View style={{ alignItems: "center", marginVertical: 8 }}>
            <WallTileFace letter={monogram(label, address.replace(/^https?:\/\/(www\.)?/i, ""))} color={shownColor} size={84} />
          </View>
          <TextInput testID="tile-name" style={styles.input} value={label} onChangeText={setLabel} placeholder="Name (optional)" placeholderTextColor={colors.muted} maxLength={24} autoCapitalize="words" />
          <TextInput
            testID="tile-address"
            style={styles.input}
            value={address}
            onChangeText={setAddress}
            placeholder="Website address"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <View style={styles.swatches}>
            {TILE_PALETTE.map((c) => (
              <Pressable
                key={c}
                accessibilityRole="button"
                accessibilityLabel={`Colour ${c}`}
                accessibilityState={{ selected: picked && color === c }}
                onPress={() => {
                  setColor(c);
                  setPicked(true);
                }}
                style={[styles.swatch, { backgroundColor: c }, picked && color === c && styles.swatchOn]}
              />
            ))}
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onCancel}>
              <Text style={styles.link}>Cancel</Text>
            </Pressable>
            {onDelete ? (
              <Pressable accessibilityRole="button" onPress={onDelete}>
                <Text style={[styles.link, { color: colors.error }]}>Remove</Text>
              </Pressable>
            ) : null}
            <Pressable testID="tile-save" accessibilityRole="button" onPress={() => onSave({ label, address, color: shownColor })}>
              <Text style={[styles.link, { fontWeight: "700" }]}>Save</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: { backgroundColor: "#1C1C1E", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36, gap: 10 },
  title: { color: "#fff", fontSize: 18, fontWeight: "700", textAlign: "center" },
  input: { backgroundColor: "#2A2A2E", color: "#fff", fontSize: 16, borderRadius: 12, paddingHorizontal: 14, height: 46 },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "center", marginVertical: 6 },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: "transparent" },
  swatchOn: { borderColor: "#fff" },
  error: { color: colors.error, fontSize: 13, textAlign: "center" },
  actions: { flexDirection: "row", justifyContent: "space-between", marginTop: 8, paddingHorizontal: 6 },
  link: { color: colors.brand, fontSize: 17 },
});
