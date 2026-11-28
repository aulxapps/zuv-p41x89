// Zuvia app constants.
// Registered: bundle ID (Apple developer portal), private GitHub repo, EAS project. Not created: App Store listing, AdMob account, in-app purchases.
// Pure file (no React Native imports), so the node tests can read it.

export const APP_NAME = "Zuvia";
export const APP_VERSION = "0.1.0"; // keep equal to app.json and package.json (a test checks)
/** `com.zuvia.app` (the first choice) is already taken by another Apple developer, so Zuvia uses this one. */
export const BUNDLE_ID = "com.deepaul.zuvia";

export const SEARCH_ENGINE_URL = "https://www.google.com/search?q=";
export const START_URL = "https://www.google.com";

/** Not set up yet: Rate / Contact / Terms / Privacy rows show "Available after launch" while these are empty. */
export const LINKS: { terms: string; privacy: string; support: string; contactEmail: string; rateUrl: string } = {
  terms: "",
  privacy: "",
  support: "",
  contactEmail: "",
  rateUrl: "",
};
