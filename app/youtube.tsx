import { useEffect } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import { openYoutubeSite, hideYoutubeSite } from "@/src/youtube-site-store";
import { youtubeVideoIdFromUrl } from "@/src/youtube-player-core";
import { YOUTUBE_CHROME_BG } from "@/src/youtube-immersive-layout";

// CarVee no longer has its own YouTube search screen or embed player. Every way into YouTube (library, queue, playlists,
// voice, Home) shows YouTube's own mobile site in the one persistent page (YoutubeSiteHost), which does the search, the
// mini-player and autoplay itself. This route only tells it what to show, and hides it again on the way out.
export default function YoutubeScreen() {
  const params = useLocalSearchParams<{ id?: string; q?: string; autoplay?: string; url?: string }>();
  useEffect(() => {
    const raw = params.q ? String(params.q) : "";
    const id = params.id ? String(params.id) : youtubeVideoIdFromUrl(raw) ?? "";
    if (params.url && !id && !raw) openYoutubeSite(String(params.url));
    else openYoutubeSite(id ? { id } : raw ? { q: raw, autoplay: params.autoplay === "1" } : undefined);
    return () => hideYoutubeSite();
  }, [params.id, params.q, params.autoplay, params.url]);
  // YouTube's own dark colour: the pre-warmed page above it fades in on the UI thread at the same time.
  return <View style={{ flex: 1, backgroundColor: YOUTUBE_CHROME_BG }} testID="youtube-screen" />;
}
