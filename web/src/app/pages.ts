// The pages and dialogs, each its own script, so the first load brings only
// the shell and the page the address names.
import { lazy } from "solid-js";
import { pageOf, type Page } from "./router";

export const AccountsPage = lazy(
  () => import("../pages/accounts/AccountsPage"),
  { export: "AccountsPage" },
);
export const ModelsPage = lazy(() => import("../pages/models/ModelsPage"), {
  export: "ModelsPage",
});
export const KeysPage = lazy(() => import("../pages/keys/KeysPage"), {
  export: "KeysPage",
});
export const UsagePage = lazy(() => import("../pages/usage/UsagePage"), {
  export: "UsagePage",
});
export const ConnectDialog = lazy(
  () => import("../pages/accounts/connect/ConnectDialog"),
  { export: "ConnectDialog" },
);
export const HelpDialog = lazy(() => import("./HelpDialog"), {
  export: "HelpDialog",
});

const scripts: Record<Page, () => Promise<unknown>> = {
  Accounts: AccountsPage.preload,
  Models: ModelsPage.preload,
  Keys: KeysPage.preload,
  Usage: UsagePage.preload,
};

// A script that fails to load here is asked for again when its page opens,
// which then reports the failure.
const ignore = () => undefined;

// Fetches the open page while the session and the state still load.
export function preloadOpenPage() {
  scripts[pageOf(location)]().catch(ignore);
}

// Fetches the other pages once the open one has its data, so moving to them
// waits for nothing.
export function preloadPages() {
  for (const load of Object.values(scripts)) load().catch(ignore);
}
