// Pure Now Playing / CarPlay Dashboard metadata mapping (unit-tested with `node --test`).
// CPNowPlayingTemplate and the CarPlay home media widget both read MPNowPlayingInfoCenter.

export type NowPlayingMapped = {
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string;
  artworkFallbacks: string[];
  playing: boolean;
  playbackRate: number;
  elapsed?: number;
  duration?: number;
  isLiveStream: boolean;
  mediaType: "audio";
};

export function youtubeArtworkCandidates(videoId: string): string[] {
  const id = (videoId ?? "").trim();
  if (!id) return [];
  return [
    `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${id}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  ];
}

export function youtubeArtworkUrl(videoId: string, existing?: string | null): string | undefined {
  const given = (existing ?? "").trim();
  if (/^https:\/\//i.test(given) && !/\/hqdefault\.jpg(?:\?|$)/i.test(given)) return given;
  return youtubeArtworkCandidates(videoId)[0];
}

export function mapYoutubeNowPlaying(input: {
  title?: string | null;
  channel?: string | null;
  id?: string | null;
  thumbnail?: string | null;
  playing: boolean;
  elapsed?: number | null;
  duration?: number | null;
}): NowPlayingMapped {
  const id = (input.id ?? "").trim();
  const artworkUrl = youtubeArtworkUrl(id, input.thumbnail);
  const elapsed = typeof input.elapsed === "number" && Number.isFinite(input.elapsed) && input.elapsed >= 0 ? input.elapsed : 0;
  const duration = typeof input.duration === "number" && Number.isFinite(input.duration) && input.duration > 0 ? input.duration : undefined;
  return {
    title: (input.title ?? "").trim() || "YouTube",
    artist: (input.channel ?? "").trim() || "YouTube",
    album: "CarVee",
    artworkUrl,
    artworkFallbacks: youtubeArtworkCandidates(id),
    playing: !!input.playing,
    playbackRate: input.playing ? 1 : 0,
    elapsed,
    duration,
    isLiveStream: false,
    mediaType: "audio",
  };
}

export function mapRadioNowPlaying(input: {
  title?: string | null;
  subtitle?: string | null;
  thumbnail?: string | null;
  playing: boolean;
}): NowPlayingMapped {
  const art = (input.thumbnail ?? "").trim();
  const artworkUrl = /^https:\/\//i.test(art) ? art : undefined;
  return {
    title: (input.title ?? "").trim() || "Live Radio",
    artist: (input.subtitle ?? "").trim() || "Live Radio",
    album: "CarVee Live Radio",
    artworkUrl,
    artworkFallbacks: artworkUrl ? [artworkUrl] : [],
    playing: !!input.playing,
    playbackRate: input.playing ? 1 : 0,
    isLiveStream: true,
    mediaType: "audio",
  };
}
