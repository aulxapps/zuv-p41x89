// A wall tile face: a coloured, softly shaded rounded square with a big white letter or monogram. Never a logo.
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text } from "react-native";

import { shadeHex } from "./wall-core.ts";

export function WallTileFace({ letter, color, size = 96, radius }: { letter: string; color: string; size?: number; radius?: number }) {
  const r = radius ?? Math.round(size * 0.28);
  return (
    <LinearGradient colors={[shadeHex(color, 0.14), shadeHex(color, -0.32)]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={[styles.face, { width: size, height: size, borderRadius: r }]}>
      <Text style={[styles.letter, { fontSize: Math.round(size * (letter.length > 1 ? 0.36 : 0.46)) }]} allowFontScaling={false}>
        {letter}
      </Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  face: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  letter: { color: "#fff", fontWeight: "800", letterSpacing: -0.5 },
});
