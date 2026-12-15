import { Preferences, usePreference } from "@ui-sdk/solid/preferences";
import type { JSX } from "@solidjs/web";
import { createEffect } from "solid-js";
import { colorScheme, hideEmails, poolBasis } from "./preferences";

const preferences = [colorScheme, hideEmails, poolBasis];

// The page colour of each scheme, --color-bg in style.css. The browser's
// preference is unknown until it is read, and the dashboard starts dark.
const pageColors = { light: "#f1f1f1", dark: "#000000", unknown: "#000000" };

// Puts the browser's saved choices on <html> for everything inside.
export function AppPreferences(props: { children: JSX.Element }) {
  return (
    <Preferences preferences={preferences}>
      <ThemeColor />
      {props.children}
    </Preferences>
  );
}

// Keeps the browser's own bars the colour of the page. Draws nothing.
function ThemeColor() {
  const scheme = usePreference(colorScheme);
  createEffect(
    () => scheme().resolved,
    (resolved) => {
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", pageColors[resolved]);
    },
  );
  return null;
}
