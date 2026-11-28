// One way to open a link from the start page, Bookmarks and History: route by destination (YouTube stack / official app / browser tab).
import { Alert } from "react-native";
import type { useRouter } from "expo-router";

type Router = ReturnType<typeof useRouter>;

import { youtubeSiteRoute } from "@/src/youtube-session-core";
import { maybeShowInterstitial } from "./ads-runtime";
import { openOfficialApp } from "./launch-service";
import { tabsStore } from "./stores";
import { activeTab, newTab, updateTab } from "./tabs-core.ts";
import { destinationFor, type Destination } from "./tiles-core.ts";

export function openDestination(router: Router, dest: Destination, url: string) {
  if (dest.kind === "youtube") {
    router.push(youtubeSiteRoute(url));
  } else if (dest.kind === "drm-app") {
    void openOfficialApp(dest.tile).then((r) => r === "failed" && Alert.alert("Could not open", `${dest.tile.label} could not be opened on this device.`));
  } else {
    tabsStore.set((st) => {
      const cur = activeTab(st);
      return cur.url === url ? st : cur.url ? newTab(st, url) : updateTab(st, cur.id, { url });
    });
    router.push({ pathname: "/browser", params: { url } });
    // A natural pause: at most one skippable interstitial, never while anything is playing (ads-core decides).
    setTimeout(() => maybeShowInterstitial("browser-open"), 700);
  }
}

export function openUrl(router: Router, url: string) {
  openDestination(router, destinationFor(url), url);
}
