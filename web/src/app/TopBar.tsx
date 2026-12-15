import { Boxes, ChartColumn, KeyRound, Users } from "@lucide/solid";
import { usePreference } from "@ui-sdk/solid/preferences";
import { For, Show } from "solid-js";
import { IconButton } from "../ui/Button";
import { lifted } from "../ui/classes";
import { colorScheme } from "./preferences";
import { pages, pathOf, plainClick, type Page } from "./router";
import { SettingsMenu, themeIcons, themeLabels, themes } from "./SettingsMenu";

const pageIcons = {
  Accounts: Users,
  Models: Boxes,
  Keys: KeyRound,
  Usage: ChartColumn,
} satisfies Record<Page, unknown>;

function RouterLogo() {
  return (
    <svg
      class="h-6.5 w-6.5 max-sm:w-5.75"
      width="30"
      height="30"
      viewBox="4 4 24 24"
      fill="none"
      stroke-width="3.75"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M7.25 8.5 16 23.5" stroke="currentColor" />
      <path d="M24.75 8.5 19.94 16.75" stroke="var(--color-accent)" />
    </svg>
  );
}

// On phones the navigation is a bar pinned to the bottom edge, with the page
// names under their icons.
const nav =
  "flex items-center gap-0.5 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-15 max-sm:grid max-sm:auto-cols-[minmax(0,1fr)] max-sm:grid-flow-col max-sm:gap-1 max-sm:border-t max-sm:border-border max-sm:bg-bg max-sm:px-2 max-sm:pt-1.5 max-sm:pb-[calc(6px+env(safe-area-inset-bottom))]";
const navLink =
  "flex h-8.5 items-center gap-2 rounded-lg px-3 font-medium max-sm:h-12.5 max-sm:flex-col max-sm:justify-center max-sm:gap-1.25 max-sm:px-0 max-sm:text-[12px]";

export function TopBar(props: {
  // Set once signed in, so the pages can open.
  signedIn: boolean;
  page: Page;
  navigate: (page: Page) => void;
  onHelp: () => void;
  onSignOut: () => void;
}) {
  // The address is real, so the browser can open it in a new tab.
  const open = (to: Page) => (e: MouseEvent) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    props.navigate(to);
  };
  return (
    <header class="mx-auto flex h-17 max-w-[1280px] items-center gap-7 px-7.5 max-xl:px-6 max-md:gap-4 max-sm:h-14 max-sm:px-4">
      <a
        class="flex items-center gap-2.5 text-[16px] font-[650] tracking-[-0.3px] whitespace-nowrap max-sm:gap-2"
        href={pathOf("Accounts")}
        onClick={open("Accounts")}
      >
        <RouterLogo />
        vrouter
      </a>
      <Show when={props.signedIn}>
        <nav class={nav} aria-label="Main navigation" data-bottom-nav>
          <For each={pages}>
            {(item) => {
              const Icon = pageIcons[item];
              return (
                <a
                  href={pathOf(item)}
                  class={[
                    navLink,
                    props.page === item ? lifted : "text-muted hover:text-text",
                  ]}
                  aria-current={props.page === item ? "page" : undefined}
                  onClick={open(item)}
                >
                  <Icon size={15} aria-hidden="true" />
                  {item}
                </a>
              );
            }}
          </For>
        </nav>
      </Show>
      <div class="ml-auto flex items-center">
        <Show when={props.signedIn} fallback={<ThemeButton />}>
          <SettingsMenu onHelp={props.onHelp} onSignOut={props.onSignOut} />
        </Show>
      </div>
    </header>
  );
}

// The sign-in screen has no settings menu, so the theme gets a button that
// steps through the choices.
function ThemeButton() {
  const scheme = usePreference(colorScheme);
  const next = () =>
    themes[(themes.indexOf(scheme().value) + 1) % themes.length] ?? "system";
  return (
    <IconButton
      label={`Theme: ${themeLabels[scheme().value]}. Switch to ${themeLabels[next()]}`}
      onClick={() => {
        colorScheme.set(next());
      }}
    >
      {themeIcons[scheme().value]({ size: 16 })}
    </IconButton>
  );
}
