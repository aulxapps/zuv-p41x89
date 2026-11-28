import test from "node:test";
import assert from "node:assert/strict";
import { addBookmark, removeBookmark, isBookmarked, renameBookmark, normalizeBookmarks, MAX_BOOKMARKS } from "../src/zuvia/bookmarks-core.ts";
import { recordVisit, removeEntry, clearHistory, groupByDay, normalizeHistory, MAX_HISTORY } from "../src/zuvia/history-core.ts";
import { initialTabs, newTab, closeTab, selectTab, updateTab, activeTab, MAX_TABS } from "../src/zuvia/tabs-core.ts";

test("bookmarks: add, dedupe, rename, remove, reject non-web urls", () => {
  let l = addBookmark([], { title: "Example", url: "https://example.com/" }, 1000);
  assert.equal(l.length, 1);
  assert.equal(addBookmark(l, { title: "dup", url: "https://EXAMPLE.com/#x" }, 2000).length, 1, "same page, fragment / case ignored");
  assert.equal(addBookmark(l, { title: "x", url: "javascript:alert(1)" }, 3000).length, 1);
  l = addBookmark(l, { title: "", url: "https://www.reddit.com/r/a" }, 4000);
  assert.equal(l[0].title, "reddit.com", "untitled falls back to the host");
  assert.equal(isBookmarked(l, "https://reddit.com/r/a"), false, "different host spelling is a different page");
  assert.equal(isBookmarked(l, "https://www.reddit.com/r/a#c"), true);
  l = renameBookmark(l, l[0].id, "  Reddit A ");
  assert.equal(l[0].title, "Reddit A");
  assert.equal(renameBookmark(l, l[0].id, "   ")[0].title, "Reddit A");
  assert.equal(removeBookmark(l, l[0].id).length, 1);
});

test("bookmarks: cap and stored-data cleanup", () => {
  let l: any[] = [];
  for (let i = 0; i < MAX_BOOKMARKS + 5; i++) l = addBookmark(l, { title: `t${i}`, url: `https://x.com/${i}` }, i + 1);
  assert.equal(l.length, MAX_BOOKMARKS);
  assert.equal(l[0].title, `t${MAX_BOOKMARKS + 4}`, "newest first");
  assert.deepEqual(normalizeBookmarks("nope"), []);
  assert.equal(normalizeBookmarks([{ url: "https://a.com", title: "A" }, { url: "javascript:1" }, null, 5]).length, 1);
});

test("history: records, collapses repeats, honours the privacy switch, caps", () => {
  const t0 = 1_700_000_000_000;
  let h = recordVisit([], { url: "https://a.com", title: "A" }, { enabled: true, now: t0 });
  assert.equal(h.length, 1);
  assert.equal(recordVisit(h, { url: "https://a.com", title: "A" }, { enabled: true, now: t0 + 10 }).length, 1);
  const titled = recordVisit(h, { url: "https://a.com/#z", title: "A page" }, { enabled: true, now: t0 + 5000 });
  assert.equal(titled.length, 1);
  assert.equal(titled[0].title, "A page");
  assert.equal(recordVisit(h, { url: "https://b.com", title: "B" }, { enabled: false, now: t0 + 1 }).length, 1, "Browsing History off: nothing recorded");
  assert.equal(recordVisit(h, { url: "about:blank", title: "" }, { enabled: true, now: t0 + 1 }).length, 1);
  h = recordVisit(h, { url: "https://b.com", title: "" }, { enabled: true, now: t0 + 9000 });
  assert.equal(h[0].title, "b.com");
  assert.equal(h.length, 2);
  assert.deepEqual(clearHistory(), []);
  assert.equal(removeEntry(h, h[0].id).length, 1);
  let big: any[] = [];
  for (let i = 0; i < MAX_HISTORY + 3; i++) big = recordVisit(big, { url: `https://x.com/${i}`, title: "" }, { enabled: true, now: t0 + i * 2000 });
  assert.equal(big.length, MAX_HISTORY);
  assert.deepEqual(normalizeHistory(undefined), []);
});

test("history: Today / Yesterday / dated groups in the user's time zone", () => {
  const ADELAIDE = 630; // UTC+10:30
  const now = Date.UTC(2026, 10, 28, 3, 0); // 28 Nov 2026 13:30 Adelaide
  const mk = (id: string, t: number) => ({ id, url: `https://x.com/${id}`, title: id, visitedAt: t });
  const list = [
    mk("a", now - 3_600_000),
    mk("b", Date.UTC(2026, 10, 27, 20, 0)), // 28 Nov 06:30 Adelaide -> still today
    mk("c", Date.UTC(2026, 10, 27, 3, 0)), // 27 Nov Adelaide -> yesterday
    mk("d", Date.UTC(2026, 10, 20, 3, 0)),
  ];
  const g = groupByDay(list, now, ADELAIDE);
  assert.deepEqual(g.map((x) => x.label), ["Today", "Yesterday", "Fri 20 Nov"]);
  assert.deepEqual(g[0].entries.map((e) => e.id), ["a", "b"]);
});

test("tabs: new, select, close, never zero tabs, cap", () => {
  let s = initialTabs("https://a.com");
  const first = s.activeId;
  s = newTab(s, "https://b.com");
  assert.equal(s.tabs.length, 2);
  assert.equal(activeTab(s).url, "https://b.com");
  s = updateTab(s, s.activeId, { title: "B", url: "https://b.com/x" });
  assert.equal(activeTab(s).title, "B");
  assert.equal(selectTab(s, "nope").activeId, s.activeId);
  s = selectTab(s, first);
  const second = s.tabs[1].id;
  s = closeTab(s, second);
  assert.equal(s.tabs.length, 1);
  assert.equal(s.activeId, first);
  s = closeTab(s, first);
  assert.equal(s.tabs.length, 1, "closing the last tab leaves one blank tab");
  assert.equal(activeTab(s).url, "");
  for (let i = 0; i < MAX_TABS + 4; i++) s = newTab(s, "");
  assert.equal(s.tabs.length, MAX_TABS);
});
