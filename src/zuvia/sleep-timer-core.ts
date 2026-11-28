// Sleep Timer (Settings > Video Player). Pure. The store pauses YouTube and any playing page when the deadline passes.
export const SLEEP_OPTIONS_MIN = [0, 15, 30, 45, 60, 90] as const; // 0 = Off

export function sleepDeadline(now: number, minutes: number): number | null {
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  return now + Math.round(minutes) * 60_000;
}

export function remainingMs(deadline: number | null, now: number): number {
  return deadline == null ? 0 : Math.max(0, deadline - now);
}

export function isExpired(deadline: number | null, now: number): boolean {
  return deadline != null && now >= deadline;
}

export function formatRemaining(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

export function optionLabel(min: number): string {
  if (min <= 0) return "Off";
  if (min % 60 === 0) return `${min / 60} hour${min === 60 ? "" : "s"}`;
  if (min > 60) return `${Math.floor(min / 60)} h ${min % 60} min`;
  return `${min} minutes`;
}

/** Script injected into the active page when the timer ends: pauses every <video> / <audio>. */
export const PAUSE_ALL_MEDIA_SCRIPT =
  "(function(){try{document.querySelectorAll('video,audio').forEach(function(m){try{m.pause()}catch(e){}})}catch(e){}})();true;";
