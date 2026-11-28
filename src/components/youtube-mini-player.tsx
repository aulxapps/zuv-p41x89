import { ReactNode, useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { colors, radius, spacing } from "@/src/theme";
import { duration, easeCalm, haptic } from "@/src/theme/motion";
import {
  MINI_BAR_HEIGHT,
  MINI_SIDE_PAD,
  browseContentInsets,
  chromeOpacity,
  expandedVideoSize,
  miniPlayerTravel,
  miniPlayerTransform,
  miniVideoSize,
  progressFromDrag,
  snapMiniProgress,
  videoGestureZoneHeight,
} from "@/src/youtube-mini-player-core";

type Props = {
  visible: boolean;
  title: string;
  subtitle?: string;
  playing: boolean;
  docked: boolean;
  onDockedChange: (docked: boolean) => void;
  onPlayPause: () => void;
  onClose: () => void;
  onSkipPrevious?: () => void;
  onSkipNext?: () => void;
  player: ReactNode;
  expandedChrome?: ReactNode;
  children: ReactNode;
};

// Mini-player shell for Live Radio: one instance stays mounted and is only transformed (scale + translate), never remounted,
// so audio keeps playing while the user browses. (YouTube no longer uses this; it is YouTube's own page.)
export function YoutubeMiniStage({
  visible,
  title,
  subtitle,
  playing,
  docked,
  onDockedChange,
  onPlayPause,
  onClose,
  onSkipPrevious,
  onSkipNext,
  player,
  expandedChrome,
  children,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [chromeH, setChromeH] = useState(0);
  const video = expandedVideoSize(width);
  // The expanded video sits below the status bar / Dynamic Island, not under it.
  const top = insets.top;
  const travel = miniPlayerTravel(height, top, insets.bottom);
  const progress = useSharedValue(docked ? 1 : 0);
  const start = useSharedValue(0);
  const travelSV = useSharedValue(travel);
  travelSV.value = travel;

  useEffect(() => {
    progress.value = withTiming(docked ? 1 : 0, { duration: duration.calm, easing: easeCalm });
  }, [docked, progress]);

  const setDocked = useCallback((next: boolean) => {
    if (next !== docked) {
      haptic.select();
      onDockedChange(next);
    }
  }, [docked, onDockedChange]);

  const pan = usePanGesture({
    enabled: visible,
    activeOffsetY: [-8, 8],
    failOffsetX: [-32, 32],
    onActivate: () => {
      "worklet";
      start.value = progress.value;
    },
    onUpdate: (e) => {
      "worklet";
      const from = start.value < 0.5 ? "expanded" : "minimized";
      progress.value = progressFromDrag(e.translationY, travelSV.value, from);
    },
    onDeactivate: (e) => {
      "worklet";
      const next = snapMiniProgress(progress.value, e.velocityY, start.value < 0.5 ? "expanded" : "minimized");
      progress.value = withTiming(next, { duration: duration.calm, easing: easeCalm });
      scheduleOnRN(setDocked, next === 1);
    },
  });

  const videoStyle = useAnimatedStyle(() => {
    const t = miniPlayerTransform(progress.value, {
      screenWidth: width,
      screenHeight: height,
      expandedTop: top,
      bottomInset: insets.bottom,
    });
    return {
      transform: [{ translateX: t.translateX }, { translateY: t.translateY }, { scale: t.scale }],
    };
  });

  const expandedStyle = useAnimatedStyle(() => {
    const o = chromeOpacity(progress.value);
    return {
      opacity: o.expanded,
      pointerEvents: progress.value > 0.5 ? "none" : "auto",
    };
  });

  const miniStyle = useAnimatedStyle(() => {
    const o = chromeOpacity(progress.value);
    return {
      opacity: o.mini,
      pointerEvents: progress.value < 0.5 ? "none" : "auto",
    };
  });

  const browseStyle = useAnimatedStyle(() => browseContentInsets(progress.value, top + video.height + chromeH, insets.bottom));

  // Opaque backdrop while expanded (a real full-screen player), fading out as you drag so the page behind shows through and becomes usable.
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: chromeOpacity(progress.value).expanded,
    pointerEvents: progress.value > 0.5 ? "none" : "auto",
  }));

  if (!visible) {
    return <View style={styles.body}>{children}</View>;
  }

  const mini = miniVideoSize();

  return (
    <View style={styles.body}>
      <Animated.View style={[{ flex: 1 }, browseStyle]}>{children}</Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={styles.overlay} pointerEvents="box-none" testID="yt-player-stage">
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.surface }, backdropStyle]} testID="yt-player-backdrop" />
          <Animated.View
            style={[
              styles.video,
              { width: video.width, height: video.height, top },
              videoStyle,
            ]}
            testID="yt-player-shell"
          >
            {player}
            {/* Native gesture layer over the WebView: the iframe otherwise swallows vertical pans. It covers the whole video
                except YouTube's bottom controls strip (docked: the whole thumbnail), so a downward drag anywhere on the video minimizes. */}
            <Pressable
              style={[styles.zone, { height: videoGestureZoneHeight(video.height, docked, 0) }]}
              onPress={() => (docked ? onDockedChange(false) : undefined)}
              testID="yt-mini-drag"
              accessibilityRole="button"
              accessibilityLabel={docked ? "Expand player" : "Swipe down to minimize"}
            >
              {!docked ? (
                <View style={styles.handleWrap} pointerEvents="none">
                  <View style={styles.handle} />
                </View>
              ) : null}
            </Pressable>
          </Animated.View>

          <Animated.View
            style={[styles.expandedChrome, { top: top + video.height }, expandedStyle]}
            onLayout={(e) => setChromeH(e.nativeEvent.layout.height)}
          >
            {expandedChrome}
          </Animated.View>

          <Animated.View
            style={[styles.miniBar, { bottom: insets.bottom, height: MINI_BAR_HEIGHT }, miniStyle]}
            testID="yt-mini-player"
          >
            <Pressable
              style={[styles.miniHit, { paddingLeft: MINI_SIDE_PAD + mini.width + spacing.sm }]}
              onPress={() => onDockedChange(false)}
              testID="yt-mini-expand"
              accessibilityRole="button"
              accessibilityLabel="Expand player"
            >
              <View style={styles.miniText}>
                <Text style={styles.miniTitle} numberOfLines={1}>
                  {title}
                </Text>
                {subtitle ? (
                  <Text style={styles.miniSub} numberOfLines={1}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
            </Pressable>
            {onSkipPrevious ? (
              <Pressable testID="yt-mini-prev" onPress={onSkipPrevious} style={styles.miniBtn} accessibilityRole="button" accessibilityLabel="Previous">
                <Ionicons name="play-skip-back" size={20} color={colors.onSurface} />
              </Pressable>
            ) : null}
            <Pressable
              testID="yt-mini-play"
              onPress={onPlayPause}
              style={styles.miniBtn}
              accessibilityRole="button"
              accessibilityLabel={playing ? "Pause" : "Play"}
            >
              <Ionicons name={playing ? "pause" : "play"} size={22} color={colors.onSurface} />
            </Pressable>
            {onSkipNext ? (
              <Pressable testID="yt-mini-next" onPress={onSkipNext} style={styles.miniBtn} accessibilityRole="button" accessibilityLabel="Next">
                <Ionicons name="play-skip-forward" size={20} color={colors.onSurface} />
              </Pressable>
            ) : null}
            <Pressable
              testID="yt-mini-close"
              onPress={onClose}
              style={styles.miniBtn}
              accessibilityRole="button"
              accessibilityLabel="Close player"
            >
              <Ionicons name="close" size={20} color={colors.onSurface} />
            </Pressable>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFill, zIndex: 4 },
  zone: { position: "absolute", top: 0, left: 0, right: 0 },
  video: { position: "absolute", top: 0, left: 0, backgroundColor: "#000000", overflow: "hidden" },
  handleWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 24,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 8,
  },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.55)" },
  expandedChrome: { position: "absolute", left: 0, right: 0 },
  miniBar: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surfaceSecondary,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.glassBorder,
    paddingRight: spacing.sm,
  },
  miniHit: { flex: 1, height: "100%", justifyContent: "center", paddingRight: spacing.sm },
  miniText: { gap: 2 },
  miniTitle: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },
  miniSub: { color: colors.muted, fontSize: 12 },
  miniBtn: {
    width: 44,
    height: 44,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
});
