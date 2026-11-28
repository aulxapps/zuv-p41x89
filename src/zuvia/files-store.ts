// Files: the app's own "Zuvia Files" folder (documents directory). Imports come from the Files app picker or the Photos library
// (system photo picker, no library permission prompt); downloads come from web pages. YouTube / DRM-service media is refused by files-core.isDownloadAllowed.
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";

import { fileNameFromUrl, isDownloadAllowed, photoFileName, uniqueFileName, type FileRow } from "./files-core.ts";

export type StoredFile = FileRow & { uri: string };

function folder(): Directory {
  const d = new Directory(Paths.document, "Zuvia Files");
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

export function listFiles(): StoredFile[] {
  try {
    return folder()
      .list()
      .filter((e): e is File => e instanceof File)
      .map((f) => ({ name: f.name, uri: f.uri, size: f.size ?? 0, modified: f.modificationTime ?? 0 }));
  } catch {
    return [];
  }
}

function existingNames(): string[] {
  return listFiles().map((f) => f.name);
}

/** Copy a picked file (Files app picker) into Zuvia Files. */
export function importFromUri(sourceUri: string, desiredName: string): StoredFile | null {
  try {
    const name = uniqueFileName(desiredName, existingNames());
    const dest = new File(folder(), name);
    new File(sourceUri).copy(dest);
    return { name, uri: dest.uri, size: dest.size ?? 0, modified: dest.modificationTime ?? Date.now() };
  } catch {
    return null;
  }
}

export async function pickAndImport(): Promise<StoredFile[]> {
  const res = await File.pickFileAsync({ multipleFiles: true });
  const picked = "result" in res ? res.result : null;
  if (!picked || (res as { canceled?: boolean }).canceled) return [];
  const files = Array.isArray(picked) ? picked : [picked];
  const out: StoredFile[] = [];
  for (const f of files) {
    const r = importFromUri(f.uri, f.name);
    if (r) out.push(r);
  }
  return out;
}

/** Pick photos and videos from the Photos library (system picker, multiple) and copy them into Zuvia Files. */
export async function pickPhotosAndImport(): Promise<StoredFile[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsMultipleSelection: true,
    selectionLimit: 0,
    quality: 1,
  });
  if (res.canceled) return [];
  const out: StoredFile[] = [];
  for (const a of res.assets) {
    const r = importFromUri(a.uri, photoFileName(a));
    if (r) out.push(r);
  }
  return out;
}

/** Download a file a web page offered. Returns null if the host is refused (YouTube / DRM media) or the download fails. */
export async function downloadToFiles(url: string, suggestedName?: string): Promise<StoredFile | null> {
  if (!isDownloadAllowed(url)) return null;
  try {
    const name = uniqueFileName(suggestedName || fileNameFromUrl(url), existingNames());
    const dest = new File(folder(), name);
    const f = await File.downloadFileAsync(url, dest);
    return { name, uri: f.uri, size: f.size ?? 0, modified: f.modificationTime ?? Date.now() };
  } catch {
    return null;
  }
}

export function deleteStoredFile(uri: string): boolean {
  try {
    new File(uri).delete();
    return true;
  } catch {
    return false;
  }
}

export async function previewStoredFile(uri: string): Promise<void> {
  try {
    await new File(uri).preview();
  } catch {}
}
