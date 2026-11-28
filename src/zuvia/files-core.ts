// Files. Pure helpers for the Files screen (imports and downloads live in the app's own Zuvia Files folder).
//
// 5.2.3 / PLAN.md: Zuvia must not save, convert or download media from YouTube or the DRM streaming services. The download
// guard below refuses those hosts, so a web page cannot drop their media into Files.

export type FileKind = "video" | "audio" | "image" | "document" | "other";

const EXT: Record<FileKind, string[]> = {
  video: ["mp4", "m4v", "mov", "mkv", "webm", "avi", "3gp"],
  audio: ["mp3", "m4a", "aac", "wav", "flac", "ogg", "opus"],
  image: ["jpg", "jpeg", "png", "gif", "webp", "heic", "bmp", "svg"],
  document: ["pdf", "txt", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "csv", "rtf", "epub", "zip"],
  other: [],
};

export function fileKind(name: string, mime?: string | null): FileKind {
  const m = (mime ?? "").toLowerCase();
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (m.startsWith("image/")) return "image";
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  for (const k of ["video", "audio", "image", "document"] as const) if (EXT[k].includes(ext)) return k;
  return "other";
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

/** A file name that is safe on disk and not already used: "clip.mp4" -> "clip 2.mp4". */
export function uniqueFileName(desired: string, existing: string[]): string {
  const clean = (desired || "file").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "").trim() || "file";
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  if (!taken.has(clean.toLowerCase())) return clean;
  const dot = clean.lastIndexOf(".");
  const base = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  for (let i = 2; i < 10_000; i += 1) {
    const cand = `${base} ${i}${ext}`;
    if (!taken.has(cand.toLowerCase())) return cand;
  }
  return `${base} ${Date.now()}${ext}`;
}

export function fileNameFromUrl(url: string, fallback = "download"): string {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() ?? "");
    return last || fallback;
  } catch {
    return fallback;
  }
}

const BLOCKED_DOWNLOAD_HOSTS = ["youtube.com", "youtu.be", "googlevideo.com", "ytimg.com", "netflix.com", "nflxvideo.net", "primevideo.com", "amazonvideo.com", "kayosports.com.au"];

/** false for media hosts of YouTube and the DRM services (guideline 5.2.3, YouTube Developer Policies III.E.1). */
export function isDownloadAllowed(url: string): boolean {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (!/^https?:/i.test(url)) return false;
  return !BLOCKED_DOWNLOAD_HOSTS.some((h) => host === h || host.endsWith("." + h));
}

export type SortKey = "name" | "date" | "size";
export type FileRow = { name: string; size: number; modified: number };

export function sortFiles<T extends FileRow>(rows: T[], key: SortKey): T[] {
  const copy = [...rows];
  if (key === "name") copy.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  else if (key === "size") copy.sort((a, b) => b.size - a.size);
  else copy.sort((a, b) => b.modified - a.modified);
  return copy;
}

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "image/heif": "heif", "image/gif": "gif", "image/webp": "webp",
  "video/mp4": "mp4", "video/quicktime": "mov", "video/x-m4v": "m4v",
};

/** A name for a photo / video picked from the Photos library (the picker may report no file name): "IMG_0042.HEIC" stays, otherwise
 *  "Photo 2026-11-28 14.03.09.jpg" / "Video ...mov" from the type and the local time. */
export function photoFileName(asset: { fileName?: string | null; uri?: string; mimeType?: string | null; type?: string | null }, now: Date = new Date()): string {
  const given = (asset.fileName ?? "").trim();
  if (given) return given;
  const mime = (asset.mimeType ?? "").toLowerCase();
  const isVideo = asset.type === "video" || mime.startsWith("video/");
  const fromUri = (asset.uri ?? "").split(/[?#]/)[0].split(".").pop() ?? "";
  const ext = MIME_EXT[mime] ?? (/^[a-z0-9]{2,4}$/i.test(fromUri) ? fromUri.toLowerCase() : isVideo ? "mov" : "jpg");
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}.${p(now.getMinutes())}.${p(now.getSeconds())}`;
  return `${isVideo ? "Video" : "Photo"} ${stamp}.${ext}`;
}
