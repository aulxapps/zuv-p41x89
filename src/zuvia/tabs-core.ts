// Browser tabs. Pure.
export type Tab = { id: string; url: string; title: string };
export type TabsState = { tabs: Tab[]; activeId: string };
export const MAX_TABS = 20;

export function initialTabs(url = ""): TabsState {
  const t: Tab = { id: "t1", url, title: "" };
  return { tabs: [t], activeId: t.id };
}

let counter = 1;
export function newTab(state: TabsState, url = ""): TabsState {
  if (state.tabs.length >= MAX_TABS) return { ...state, activeId: state.tabs[state.tabs.length - 1].id };
  counter += 1;
  const t: Tab = { id: `t${counter}-${state.tabs.length}`, url, title: "" };
  return { tabs: [...state.tabs, t], activeId: t.id };
}

/** Closing the last tab leaves one blank tab (the browser never has zero tabs). */
export function closeTab(state: TabsState, id: string): TabsState {
  const i = state.tabs.findIndex((t) => t.id === id);
  if (i < 0) return state;
  const tabs = state.tabs.filter((t) => t.id !== id);
  if (tabs.length === 0) return initialTabs("");
  if (state.activeId !== id) return { tabs, activeId: state.activeId };
  return { tabs, activeId: tabs[Math.min(i, tabs.length - 1)].id };
}

export function selectTab(state: TabsState, id: string): TabsState {
  return state.tabs.some((t) => t.id === id) ? { ...state, activeId: id } : state;
}

export function updateTab(state: TabsState, id: string, patch: Partial<Pick<Tab, "url" | "title">>): TabsState {
  return { ...state, tabs: state.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
}

export function activeTab(state: TabsState): Tab {
  return state.tabs.find((t) => t.id === state.activeId) ?? state.tabs[0];
}
