import type { useRouter } from "expo-router";

type Router = ReturnType<typeof useRouter>;

// In-memory "Play All" queue shared by the player and the YouTube screen.
export type QueueItem = { id?: string; title: string; url: string; source: string; thumbnail?: string | null };

let state: { name: string; items: QueueItem[]; index: number } | null = null;

export const queue = {
  set(items: QueueItem[], index: number, name: string) {
    state = { items, index, name };
  },
  clear() {
    state = null;
  },
  get() {
    return state;
  },
  hasNext() {
    return !!state && state.index < state.items.length - 1;
  },
  hasPrev() {
    return !!state && state.index > 0;
  },
  peek(step: 1 | -1): QueueItem | null {
    if (!state) return null;
    const i = state.index + step;
    if (i < 0 || i >= state.items.length) return null;
    return state.items[i];
  },
  advance(step: 1 | -1): QueueItem | null {
    if (!state) return null;
    const i = state.index + step;
    if (i < 0 || i >= state.items.length) return null;
    state.index = i;
    return state.items[i];
  },
};

export function youtubeIdFrom(url: string): string | null {
  const m = url.match(/(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{6,20})/);
  return m ? m[1] : null;
}

// Opens any item in the right screen (YouTube embed vs native player).
export function playItem(router: Router, item: QueueItem, opts: { replace?: boolean; fromQueue?: boolean } = {}) {
  const nav = opts.replace ? router.replace : router.push;
  const fromQueue = opts.fromQueue ? "1" : "";
  const yt = item.source === "youtube" ? youtubeIdFrom(item.url) : null;
  if (yt) {
    nav({ pathname: "/youtube", params: { id: yt, title: item.title, thumbnail: item.thumbnail ?? "", fromQueue } });
  } else {
    nav({
      pathname: "/player",
      params: { url: item.url, title: item.title, thumbnail: item.thumbnail ?? "", source: item.source, fromQueue },
    });
  }
}

// Advance the queue and open the next item in place. Returns false when the queue is done.
export function playNext(router: Router, step: 1 | -1 = 1): boolean {
  const next = queue.advance(step);
  if (!next) return false;
  playItem(router, next, { replace: true, fromQueue: true });
  return true;
}
