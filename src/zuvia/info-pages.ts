// Text for Settings > Tutorials, FAQ and Release Notes. Pure data; written to match what the app actually does.
export type InfoPage = { title: string; items: { heading: string; body: string }[] };

export const INFO_PAGES: Record<string, InfoPage> = {
  tutorials: {
    title: "Tutorials",
    items: [
      { heading: "Open a site", body: "Type a website or a search in the bar on the start page, or tap a tile. Google, Facebook and Reddit open inside Zuvia." },
      { heading: "YouTube", body: "The YouTube tile opens YouTube inside Zuvia. Playback can continue with the screen locked or while you use another app." },
      { heading: "Netflix, Kayo and Prime Video", body: "These tiles open the official app on your iPhone. If the app is not installed they open the website in Safari. Zuvia never plays their videos itself." },
      { heading: "Bookmarks and History", body: "Tap the bookmark icon in the browser to save a page. Bookmarks and History are on the start page." },
      { heading: "Files", body: "Add files from the Files app, or save a file from a web page. Videos from YouTube and streaming services cannot be saved." },
      { heading: "Sleep Timer", body: "Settings > Sleep Timer. Pick a length and Zuvia pauses YouTube and the current page when it ends." },
    ],
  },
  faq: {
    title: "FAQ",
    items: [
      { heading: "Why does Netflix open another app?", body: "Netflix, Kayo and Prime Video protect their videos, so they only play in their own apps." },
      { heading: "Does Zuvia keep my history?", body: "Only on this iPhone, and you can turn it off in Settings > Browsing History. YouTube keeps its own history inside YouTube." },
      { heading: "What is Privacy Lock?", body: "It asks for Face ID, Touch ID or your passcode when you open Zuvia or come back to it." },
      { heading: "Is Zuvia affiliated with YouTube, Netflix, Kayo or Prime Video?", body: "No. Those names belong to their owners. Zuvia only links to them." },
    ],
  },
  "release-notes": {
    title: "Release Notes",
    items: [{ heading: "0.1.0", body: "First development build: start page, browser, bookmarks, history, files, settings." }],
  },
};
