// Executes the launch plans from tiles-core.ts. DRM services (Netflix, Kayo, Prime Video) open their official app, then
// fall back to the https link, which iOS hands to the app (universal link) or to Safari. They are never loaded in Zuvia's WebView.
import { Linking } from "react-native";

import { launchSteps, type Tile } from "./tiles-core.ts";

export type LaunchResult = "app" | "link" | "failed";

export async function openOfficialApp(tile: Tile): Promise<LaunchResult> {
  const steps = launchSteps(tile);
  for (const step of steps) {
    try {
      if (step.type === "scheme") {
        // canOpenURL only answers for schemes listed in Info.plist LSApplicationQueriesSchemes (see app.json).
        if (await Linking.canOpenURL(step.url)) {
          await Linking.openURL(step.url);
          return "app";
        }
        continue;
      }
      await Linking.openURL(step.url);
      return "link";
    } catch {
      // try the next step
    }
  }
  return "failed";
}

/** Plain external link (for example Safari for a page Zuvia will not show). */
export async function openExternal(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
