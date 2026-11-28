import { StyleSheet, View, type ColorValue, type StyleProp, type ViewStyle } from "react-native";
import { VideoAirPlayButton } from "expo-video";
import Svg, { Path } from "react-native-svg";

import { AIRPLAY_HIT_SIZE, MATERIAL_CAST_PATH } from "../airplay-surfaces-core";

// Custom Material "cast" glyph with an invisible AVRoutePickerView (VideoAirPlayButton)
// stacked on top so a tap still opens Apple's AirPlay sheet. A wrapping Pressable would
// swallow the tap and the sheet would never open. The system icon is tinted transparent
// so only the vector glyph is visible. Opacity is left at 1 so iOS still delivers touches.
export function AirPlayRouteButton({
  size = 28,
  tint = "#ffffff",
  activeTint: _activeTint,
  testID,
  style,
  prioritizeVideoDevices = true,
}: {
  size?: number;
  tint?: ColorValue;
  activeTint?: ColorValue;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  prioritizeVideoDevices?: boolean;
}) {
  const iconSize = Math.min(size, 28);
  const hit = Math.max(AIRPLAY_HIT_SIZE, size);
  return (
    <View
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel="AirPlay"
      pointerEvents="box-none"
      style={[styles.wrap, { width: hit, height: hit }, style]}
    >
      <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24" pointerEvents="none">
        <Path d={MATERIAL_CAST_PATH} fill={tint} />
      </Svg>
      <VideoAirPlayButton
        style={styles.picker}
        tint="transparent"
        activeTint="transparent"
        prioritizeVideoDevices={prioritizeVideoDevices}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center" },
  picker: { ...StyleSheet.absoluteFill },
});
