import { tokenStore } from "./auth/token-store";

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL;

let memToken: string | null = null;

export function setMemToken(t: string | null) {
  memToken = t;
}

export const API_BASE = BASE;

export async function authHeaders(): Promise<Record<string, string>> {
  const t = memToken ?? (await tokenStore.get());
  if (t) memToken = t;
  return t ? { Authorization: `Bearer ${t}` } : {};
}

// RevenueCat app user id (set by the subscription layer once the SDK is ready). Sent so the server can
// verify CarVee Premium with RevenueCat when server-side enforcement is switched on; never an "isPro" flag.
let rcIdProvider: (() => Promise<string>) | null = null;
export function setRcIdProvider(fn: (() => Promise<string>) | null) {
  rcIdProvider = fn;
}
export async function rcHeaders(): Promise<Record<string, string>> {
  if (!rcIdProvider) return {};
  try {
    const id = await rcIdProvider();
    return id ? { "X-RC-App-User-Id": id } : {};
  } catch {
    return {};
  }
}

export async function api<T = any>(
  path: string,
  init: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const { auth = true, headers, ...rest } = init;
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    ...(headers as Record<string, string> | undefined),
    ...(await rcHeaders()),
    ...(auth ? await authHeaders() : {}),
  };
  const r = await fetch(`${BASE}/api${path}`, { ...rest, headers: h });
  if (r.status === 401) {
    throw new Error("UNAUTHORIZED");
  }
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    throw new Error(`${r.status}: ${text}`);
  }
  const ct = r.headers.get("content-type") || "";
  if (ct.includes("application/json")) return (await r.json()) as T;
  return (await r.text()) as unknown as T;
}
