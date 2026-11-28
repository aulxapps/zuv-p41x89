import { storage } from "@/src/utils/storage";
import { noteYoutubeActivity } from "@/src/youtube-interests";

import {
  YOUTUBE_SESSION_KEY,
  YoutubeSession,
  parseYoutubeSession,
  serializeYoutubeSession,
  sessionAfterNav,
  sessionAfterTime,
} from "@/src/youtube-session-core";

export {
  YOUTUBE_HOME,
  YOUTUBE_SESSION_KEY,
  isYoutubeLanding,
  isYoutubeUrl,
  startingYoutubeUrl,
  type YoutubeSession,
} from "@/src/youtube-session-core";

// One in-flight read, kept until the next write: the last browse URL is ready by the time the pre-warmed WebView is created.
let loaded: Promise<YoutubeSession | null> | null = null;

export async function loadYoutubeSession(): Promise<YoutubeSession | null> {
  if (!loaded) {
    loaded = storage.getItem(YOUTUBE_SESSION_KEY, "").then((raw) => parseYoutubeSession(typeof raw === "string" ? raw : null));
  }
  return loaded;
}

export async function writeYoutubeSession(session: YoutubeSession): Promise<void> {
  loaded = Promise.resolve(session);
  await storage.setItem(YOUTUBE_SESSION_KEY, serializeYoutubeSession(session));
}

export async function rememberYoutubeNav(prev: YoutubeSession | null, url: string, title?: string): Promise<YoutubeSession | null> {
  try {
    noteYoutubeActivity(url, title);
  } catch {}
  const next = sessionAfterNav(prev, url);
  if (next) await writeYoutubeSession(next);
  return next;
}

export async function rememberYoutubeTime(prev: YoutubeSession | null, url: string, position: number): Promise<YoutubeSession | null> {
  const next = sessionAfterTime(prev, url, position);
  if (next) await writeYoutubeSession(next);
  return next;
}
