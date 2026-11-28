// Sleep Timer runtime: counts down, then pauses YouTube (the YouTube player store) and any page registered by the browser.
import { useEffect, useState } from "react";

import { pauseYoutubePlayer } from "@/src/youtube-player-store";
import { createStore } from "./store-kit";
import { formatRemaining, isExpired, remainingMs, sleepDeadline } from "./sleep-timer-core.ts";

export const sleepStore = createStore<{ deadline: number | null }>({ deadline: null });

type Pauser = () => void;
const pausers = new Set<Pauser>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** The browser registers a function that pauses its current page's media. Returns the unregister function. */
export function registerPagePauser(fn: Pauser): () => void {
  pausers.add(fn);
  return () => {
    pausers.delete(fn);
  };
}

export function cancelSleepTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
  sleepStore.set({ deadline: null });
}

function fire() {
  timer = null;
  sleepStore.set({ deadline: null });
  try {
    pauseYoutubePlayer();
  } catch {}
  pausers.forEach((p) => {
    try {
      p();
    } catch {}
  });
}

export function startSleepTimer(minutes: number, now = Date.now()) {
  cancelSleepTimer();
  const deadline = sleepDeadline(now, minutes);
  if (deadline == null) return;
  sleepStore.set({ deadline });
  timer = setTimeout(() => {
    if (isExpired(sleepStore.get().deadline, Date.now())) fire();
    else timer = setTimeout(fire, remainingMs(sleepStore.get().deadline, Date.now()));
  }, remainingMs(deadline, now));
}

/** "12:03" while a timer runs, null when off. Ticks once a second. */
export function useSleepCountdown(): string | null {
  const { deadline } = sleepStore.use();
  const [, tick] = useState(0);
  useEffect(() => {
    if (deadline == null) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [deadline]);
  return deadline == null ? null : formatRemaining(remainingMs(deadline, Date.now()));
}
