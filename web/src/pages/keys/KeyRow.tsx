import { Ban, Ellipsis, Pencil, Trash2 } from "@lucide/solid";
import { createMemo, Show } from "solid-js";
import { keyState, type APIKey } from "../../lib/keys";
import { cx, iconButton } from "../../ui/classes";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "../../ui/Menu";
import { keyDate, keyStatus, number, type Tone } from "./format";

export type Confirm = { action: "revoke" | "delete"; key: APIKey };

// Revoked and expired keys fade, except their status and menu.
const faded = "opacity-45";
const tones: Record<Tone, string> = {
  danger: "text-danger before:bg-danger",
  amber: "text-amber before:bg-amber",
};
const statusClass = (tone: Tone) =>
  cx(
    "shrink-0 text-[12px] font-medium whitespace-nowrap before:mr-1.5 before:mb-px before:inline-block before:size-1.5 before:rounded-full",
    tones[tone],
  );

const cell =
  "py-3 pr-4.5 text-right whitespace-nowrap tabular-nums max-sm:hidden";

// One key: its name and status, the prefix and the date that matters, its
// usage and a menu of actions. A phone shows two lines: the name with its
// status and menu, then the prefix and the usage.
export function KeyRow(props: {
  apiKey: APIKey;
  onEdit: (key: APIKey) => void;
  onConfirm: (confirm: Confirm) => void;
}) {
  const state = createMemo(() => keyState(props.apiKey));
  const status = createMemo(() => keyStatus(props.apiKey));
  const label = () => props.apiKey.name || "Unnamed key";
  const off = () => state() !== "active";
  const used = () => props.apiKey.usedRequests > 0;
  const edit = () => {
    props.onEdit(props.apiKey);
  };
  return (
    <tr class="border-b border-border last:border-b-0 max-sm:flex max-sm:items-start max-sm:gap-2 max-sm:py-2">
      {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- the key's name inside is its label */}
      <th
        scope="row"
        class="min-w-0 py-3 pr-4.5 text-left font-normal max-sm:block max-sm:flex-1 max-sm:pr-0 max-sm:py-0.5"
      >
        <div class="flex min-h-6 flex-wrap items-center gap-x-2.5 gap-y-0.5 max-sm:min-h-9">
          <Show
            when={state() !== "revoked"}
            fallback={
              <span class={cx("text-[14px] font-[550] wrap-anywhere", faded)}>
                {label()}
              </span>
            }
          >
            {/* The menu's Edit is the keyboard's way in, so this is one
                focus stop fewer per row. */}
            <button
              type="button"
              tabindex="-1"
              class={cx(
                "cursor-pointer text-left text-[14px] font-[550] wrap-anywhere hover:underline hover:underline-offset-3",
                off() && faded,
              )}
              onClick={edit}
            >
              {label()}
            </button>
          </Show>
          <Show when={status()}>
            {(s) => <span class={statusClass(s().tone)}>{s().text}</span>}
          </Show>
        </div>
        <div
          class={cx(
            "mt-0.5 flex flex-wrap gap-x-2 text-[12px] text-muted",
            off() && faded,
          )}
        >
          <code>{props.apiKey.prefix}…</code>
          <span class="max-sm:hidden">{keyDate(props.apiKey)}</span>
          <span class="tabular-nums sm:hidden">
            {used()
              ? `${number(props.apiKey.usedRequests)} requests`
              : "Never used"}
          </span>
        </div>
      </th>
      <td
        class={cx(cell, used() ? "text-subtle" : "text-muted", off() && faded)}
      >
        {used() ? number(props.apiKey.usedRequests) : "Never used"}
      </td>
      <td class={cx(cell, "text-muted", off() && faded)}>
        {used() ? number(props.apiKey.usedTokens) : ""}
      </td>
      <td class="w-px py-3 text-right max-sm:block max-sm:w-auto max-sm:shrink-0 max-sm:py-0">
        <Menu>
          <MenuTrigger
            class={cx(iconButton(), "data-open:bg-hover data-open:text-text")}
            aria-label={`Actions for ${label()}`}
          >
            <Ellipsis size={16} aria-hidden="true" />
          </MenuTrigger>
          <MenuContent align="end">
            <Show when={state() !== "revoked"}>
              <MenuItem icon={<Pencil size={16} />} onSelect={edit}>
                Edit
              </MenuItem>
              <MenuItem
                icon={<Ban size={16} />}
                onSelect={() => {
                  props.onConfirm({ action: "revoke", key: props.apiKey });
                }}
              >
                Revoke
              </MenuItem>
              <MenuSeparator />
            </Show>
            <MenuItem
              danger
              icon={<Trash2 size={16} />}
              onSelect={() => {
                props.onConfirm({ action: "delete", key: props.apiKey });
              }}
            >
              Delete
            </MenuItem>
          </MenuContent>
        </Menu>
      </td>
    </tr>
  );
}
