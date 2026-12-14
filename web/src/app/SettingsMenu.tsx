import {
  CircleHelp,
  EyeOff,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Sun,
} from "@lucide/solid";
import type { ColorSchemeValue } from "@ui-sdk/core";
import { usePreference } from "@ui-sdk/solid/preferences";
import { For } from "solid-js";
import { cx, iconButton } from "../ui/classes";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/Menu";
import { colorScheme, hideEmails } from "./preferences";

export const themes = ["system", "dark", "light"] as const;
export const themeIcons = { system: Monitor, dark: Moon, light: Sun };
export const themeLabels: Record<ColorSchemeValue, string> = {
  system: "System",
  dark: "Dark",
  light: "Light",
};

// Everything that is about the dashboard rather than a page: how it looks,
// what it hides, the client API reference, and signing out.
export function SettingsMenu(props: {
  onHelp: () => void;
  onSignOut: () => void;
}) {
  const scheme = usePreference(colorScheme);
  const emails = usePreference(hideEmails);
  return (
    <Menu>
      <MenuTrigger
        class={cx(iconButton(), "data-open:bg-hover data-open:text-text")}
        aria-label="Settings"
      >
        <Settings size={17} aria-hidden="true" />
      </MenuTrigger>
      <MenuContent align="end">
        <MenuRadioGroup
          value={scheme().value}
          onValueChange={(value) => {
            colorScheme.set(value);
          }}
        >
          <MenuLabel>Theme</MenuLabel>
          <For each={themes}>
            {(theme) => (
              <MenuRadioItem
                value={theme}
                icon={themeIcons[theme]({ size: 16 })}
              >
                {themeLabels[theme]}
              </MenuRadioItem>
            )}
          </For>
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuCheckboxItem
          value="hide-emails"
          icon={<EyeOff size={16} />}
          checked={emails().value === "hidden"}
          onCheckedChange={(hidden) => {
            hideEmails.set(hidden ? "hidden" : "visible");
          }}
        >
          Hide email addresses
        </MenuCheckboxItem>
        <MenuItem icon={<CircleHelp size={16} />} onSelect={props.onHelp}>
          API endpoints
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<LogOut size={16} />} onSelect={props.onSignOut}>
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
