// Pure autoplay rules (unit-tested with `node --test`).
// When a YouTube track ends or cannot play: play the app playlist's next item if
// there is one, otherwise related, then a cached related list, then recent history
// so something always starts.

export type AutoplayVideo = {
  id: string;
  title: string;
  channel?: string;
  thumbnail?: string;
  duration?: number | null;
};

function firstPlayable(
  list: Array<AutoplayVideo | null | undefined> | null | undefined,
  exclude: Set<string>,
): AutoplayVideo | null {
  for (const v of list ?? []) {
    if (v && v.id && !exclude.has(v.id)) return v;
  }
  return null;
}

export function pickAutoplayNext(
  endedId: string,
  options: {
    queueNext?: AutoplayVideo | null;
    related?: AutoplayVideo[] | null;
    cachedRelated?: AutoplayVideo[] | null;
    history?: AutoplayVideo[] | null;
    excludeIds?: string[] | null;
    allowRepeat?: boolean;
  },
): AutoplayVideo | null {
  const ended = (endedId ?? "").trim();
  const exclude = new Set<string>([ended, ...(options.excludeIds ?? []).filter(Boolean)]);
  const queueNext = options.queueNext;
  if (queueNext && queueNext.id && !exclude.has(queueNext.id)) return queueNext;
  const fromRelated = firstPlayable(options.related, exclude);
  if (fromRelated) return fromRelated;
  const fromCache = firstPlayable(options.cachedRelated, exclude);
  if (fromCache) return fromCache;
  const fromHistory = firstPlayable(options.history, exclude);
  if (fromHistory) return fromHistory;
  // Last resort: play something so audio does not die, skipping only failed ids.
  if (options.allowRepeat) {
    const failed = new Set((options.excludeIds ?? []).filter(Boolean));
    return (
      firstPlayable(options.history, failed) ||
      firstPlayable(options.cachedRelated, failed) ||
      firstPlayable(options.related, failed) ||
      (queueNext && queueNext.id && !failed.has(queueNext.id) ? queueNext : null)
    );
  }
  return null;
}

/** Search query used to approximate YouTube up-next when a dedicated related list isn't available. */
export function relatedSearchQuery(title: string, channel?: string): string {
  return [title.trim(), (channel ?? "").trim()].filter(Boolean).join(" ").slice(0, 100);
}
