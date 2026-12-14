// The choices the dashboard remembers in this browser. Each lives in
// localStorage under the key the earlier UI used, so saved choices carry over.
// Tokens and key secrets never go here.

import {
  createColorScheme,
  createLocalStorage,
  createPreference,
} from "@ui-sdk/core";
import { bases } from "../lib/poolForecast";

// Light, dark, or the device's scheme, on <html> as data-color-scheme.
export const colorScheme = createColorScheme({
  defaultValue: "dark",
  storage: createLocalStorage("vrouter-theme"),
  global: true,
});

// Email addresses are masked unless the user chose to see them.
export const hideEmails = createPreference({
  values: ["hidden", "visible"],
  defaultValue: "hidden",
  attribute: "data-emails",
  storage: createLocalStorage("vrouter-hide-emails"),
  global: true,
});

// What the pool forecasts take as the coming rate of spending.
export const poolBasis = createPreference({
  values: bases,
  defaultValue: "day",
  attribute: "data-pool-basis",
  storage: createLocalStorage("vrouter-pool-basis"),
  global: true,
});
