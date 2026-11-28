// Zuvia app constants. Everything here is a LOCAL placeholder: nothing below has been registered anywhere.
// No bundle ID, App Store listing, repository, Google Cloud project or in-app purchase exists yet (see PLAN.md, section 11).
// Pure file (no React Native imports), so the node tests can read it.

export const APP_NAME = "Zuvia";
export const APP_VERSION = "0.1.0"; // keep equal to app.json and package.json (a test checks)
/** Placeholder only. The real bundle ID is created after Deep approves it. */
export const PLACEHOLDER_BUNDLE_ID = "com.zuvia.app";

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
