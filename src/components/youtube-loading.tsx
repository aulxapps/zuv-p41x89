import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

// The cover shown while the YouTube page is opening (until it has painted), then faded into YouTube in 250 ms.
// A = Deep's reference (white play triangle + red-to-pink line filling on a faint track).
// B = A with a soft glow on the line and a gentle shimmer sweeping along it.
// C = A with the play triangle softly pulsing as the line fills.
// Deep picks one; only this constant changes.
export const YT_LOADING_STYLE: "A" | "B" | "C" = "B";

export const YT_LOADING = {
  bg: "#1E1E1F",
  track: "rgba(255,255,255,0.14)",
  red: "#FF0033",
  pink: "#FF5A9E",
  lineW: 132,
  lineH: 3,
  gap: 14,
  icon: 24,
  fadeMs: 250,
  // indeterminate: eases toward 90 % (it never pretends to know the real progress), completes when the page paints
  holdAt: 0.9,
  holdMs: 2600,
};

export function YoutubeLoading({
  done,
  variant = YT_LOADING_STYLE,
}: {
  done: boolean;
  variant?: "A" | "B" | "C";
}) {
  const [gone, setGone] = useState(done);
  const fill = useSharedValue(0);
  const fade = useSharedValue(1);
  const loop = useSharedValue(0);

  useEffect(() => {
    if (gone) return;
    fill.set(
      withTiming(YT_LOADING.holdAt, {
        duration: YT_LOADING.holdMs,
        easing: Easing.out(Easing.cubic),
      }),
    );
    if (variant !== "A")
      loop.set(
        withRepeat(
          withTiming(1, {
            duration: variant === "B" ? 1300 : 900,
            easing: Easing.inOut(Easing.quad),
          }),
          -1,
          variant === "C",
        ),
      );
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!done || gone) return;
    fill.set(withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) }));
    fade.set(
      withDelay(
        120,
        withTiming(0, {
          duration: YT_LOADING.fadeMs,
          easing: Easing.out(Easing.quad),
        }),
      ),
    );
    const t = setTimeout(() => setGone(true), 120 + YT_LOADING.fadeMs + 30);
    return () => clearTimeout(t);
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  const rootStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const fillStyle = useAnimatedStyle(() => ({
    width: YT_LOADING.lineW * fill.value,
  }));
  const shimmerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -40 + (YT_LOADING.lineW * fill.value + 40) * loop.value },
    ],
  }));
  const iconStyle = useAnimatedStyle(() =>
    variant === "C"
      ? {
          opacity: 0.8 + 0.2 * loop.value,
          transform: [{ scale: 1 + 0.08 * loop.value }],
        }
      : {},
  );

  if (gone) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, rootStyle]}
      pointerEvents="none"
      testID="yt-loading"
    >
      <View style={styles.row}>
        <Animated.View style={iconStyle}>
          <Svg
            width={YT_LOADING.icon}
            height={YT_LOADING.icon}
            viewBox="0 0 24 24"
          >
            <Path
              d="M6 3.8c0-.9 1-1.5 1.8-1l13 8.2c.7.4.7 1.5 0 2L7.8 21.2c-.8.5-1.8-.1-1.8-1V3.8z"
              fill="#FFFFFF"
            />
          </Svg>
        </Animated.View>
        <View style={styles.track}>
          <Animated.View
            style={[
              styles.fill,
              variant === "B" ? styles.glow : null,
              fillStyle,
            ]}
          >
            <View style={styles.clip}>
              <LinearGradient
                colors={[YT_LOADING.red, YT_LOADING.pink]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
              {variant === "B" ? (
                <Animated.View style={[styles.shimmer, shimmerStyle]}>
                  <LinearGradient
                    colors={[
                      "rgba(255,255,255,0)",
                      "rgba(255,255,255,0.75)",
                      "rgba(255,255,255,0)",
                    ]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={StyleSheet.absoluteFill}
                  />
                </Animated.View>
              ) : null}
            </View>
          </Animated.View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: YT_LOADING.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  row: { flexDirection: "row", alignItems: "center", gap: YT_LOADING.gap },
  track: {
    width: YT_LOADING.lineW,
    height: YT_LOADING.lineH,
    borderRadius: YT_LOADING.lineH / 2,
    backgroundColor: YT_LOADING.track,
    overflow: "visible",
  },
  fill: { height: YT_LOADING.lineH, borderRadius: YT_LOADING.lineH / 2 },
  clip: {
    ...StyleSheet.absoluteFill,
    borderRadius: YT_LOADING.lineH / 2,
    overflow: "hidden",
  },
  glow: {
    backgroundColor: YT_LOADING.red,
    shadowColor: "#FF2D6F",
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  shimmer: { position: "absolute", top: 0, bottom: 0, width: 40 },
});
