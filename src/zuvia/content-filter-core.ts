// Settings > Privacy > Content Filters. A BASIC host filter for the in-app browser, not a complete parental control:
// a production build should ship a maintained list (or a WKContentRuleList / Screen Time web filter). Pure.
export type FilterLevel = "off" | "adult";
export const FILTER_LEVELS: FilterLevel[] = ["off", "adult"];

const ADULT_TOKENS = ["porn", "xxx", "xvideos", "xnxx", "xhamster", "redtube", "youporn", "pornhub", "brazzers", "hentai", "onlyfans", "chaturbate", "stripchat"];

export function isBlockedByFilter(url: string, level: FilterLevel): boolean {
  if (level === "off") return false;
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return ADULT_TOKENS.some((t) => host.includes(t));
}

export function filterLabel(level: FilterLevel): string {
  return level === "adult" ? "Adult sites blocked" : "Off";
}

export function blockedPageHtml(host: string): string {
  const safe = host.replace(/[<>&"']/g, "");
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#000;color:#f5f7fb;font:17px -apple-system,Helvetica,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center"><div style="padding:32px"><div style="font-size:44px;color:#7EC47C">&#9679;</div><h2>Blocked by Content Filters</h2><p style="color:#8e929a">${safe}</p><p style="color:#8e929a">Change this in Settings &gt; Privacy &gt; Content Filters.</p></div>`;
}
