import { Undo2 } from "@lucide/solid";
import { For, Show } from "solid-js";
import { keyOf, type ManagedModel } from "../../lib/models";
import { providerName, providerStyle } from "../../lib/providers";
import { IconButton, TextButton } from "../../ui/Button";
import {
  cx,
  groupCount,
  groupHeading,
  groupTitle,
  panelFrame,
} from "../../ui/classes";
import { CopyIcon, useCopied } from "../../ui/CopyField";
import { ProviderBrand } from "../../ui/ProviderBrand";
import { Switch } from "../../ui/Switch";
import type { ModelSettingsState } from "./settings";

// Switch, name, exposed ID, context and actions on one line. A phone keeps
// the switch, name and actions on the first line and puts the ID and one more
// fact under the name.
const columns =
  "grid grid-cols-[30px_minmax(0,1.2fr)_minmax(0,1fr)_64px_72px] items-center gap-x-4 max-md:grid-cols-[30px_minmax(0,1fr)_auto] max-md:gap-x-3.5";

export const compact = (n: number) =>
  Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);

// One provider's models that match the filters.
export function ModelGroup(props: {
  provider: string;
  group: ManagedModel[];
  // Every model of the provider, filtered or not, for the count.
  all: ManagedModel[];
  data: ModelSettingsState;
  onOpen: (key: string) => void;
}) {
  const value = (m: ManagedModel) => props.data.view().value(m);
  const open = () => props.group.filter((m) => (m.readOnly ?? "") === "");
  const allOn = () => open().every((m) => value(m).enabled);
  const headingId = () => `models-${props.provider}`;
  return (
    <section
      class={[panelFrame, "px-5.5 pt-4.5 pb-1.5 max-sm:px-4 max-sm:pt-4"]}
      style={providerStyle(props.provider)}
      aria-labelledby={headingId()}
    >
      <div class={cx(groupHeading, "mb-2")}>
        <ProviderBrand provider={props.provider} />
        <h2 id={headingId()} class={groupTitle}>
          {providerName(props.provider)}
        </h2>
        <span class={cx(groupCount, "tabular-nums")}>
          {props.all.filter((m) => value(m).enabled).length} of{" "}
          {props.all.length} enabled
        </span>
        <Show when={props.data.editable() && open().length > 1}>
          <TextButton
            class="ml-auto"
            disabled={props.data.saving()}
            onClick={() => {
              props.data.setEnabled(open(), !allOn());
            }}
          >
            {allOn() ? "Disable all" : "Enable all"}
          </TextButton>
        </Show>
      </div>
      <div
        class={cx(
          columns,
          "border-b border-border pb-2 text-[12px] text-muted max-md:hidden",
        )}
        aria-hidden="true"
      >
        <span />
        <span>Model</span>
        <span>Exposed as</span>
        <span class="text-right">Context</span>
        <span />
      </div>
      <ul>
        <For each={props.group} keyed={(m) => keyOf(m)}>
          {(m) => (
            <ModelRow model={m()} data={props.data} onOpen={props.onOpen} />
          )}
        </For>
      </ul>
    </section>
  );
}

function ModelRow(props: {
  model: ManagedModel;
  data: ModelSettingsState;
  onOpen: (key: string) => void;
}) {
  const [copied, copy] = useCopied();
  const view = () => props.data.view();
  const current = () => view().value(props.model);
  const readOnly = () => props.model.readOnly ?? "";
  const changed = () => view().isChanged(props.model);
  const duplicate = () => view().isDuplicate(props.model);
  const exposed = () => view().exposedID(props.model);
  const dim = () => ({ "opacity-50": !current().enabled });
  // The phone's second line: the ID and one more fact.
  const fact = () =>
    readOnly() ||
    (duplicate() ? "ID in use" : "") ||
    (props.model.context > 0 ? `${compact(props.model.context)} context` : "");
  return (
    <li
      class={[
        columns,
        "group/row relative min-h-12 border-b border-border py-2 last:border-b-0 max-md:gap-y-0.5 max-md:py-2.5",
        // A changed row is marked in the panel's margin.
        {
          "before:absolute before:inset-y-2.5 before:-left-3.5 before:w-0.5 before:rounded-[1px] before:bg-accent max-sm:before:-left-2.5":
            changed(),
        },
      ]}
    >
      <span class="relative z-1 flex max-md:row-span-2 max-md:self-start max-md:pt-0.5">
        <Switch
          checked={current().enabled}
          label={`Expose ${props.model.id}`}
          disabled={!props.data.editable() || readOnly() !== ""}
          busy={props.data.saving()}
          onChange={(on) => {
            props.data.edit(props.model, { enabled: on });
          }}
        />
      </span>
      {/* The name's button covers the whole row, so a tap anywhere but the
          switch and the actions opens the details. */}
      <button
        type="button"
        class={[
          "flex min-w-0 items-baseline gap-2.5 text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent max-md:col-start-2 max-md:row-start-1",
          dim(),
        ]}
        onClick={() => {
          props.onOpen(keyOf(props.model));
        }}
      >
        <span class="max-w-full shrink-0 truncate text-[14px] font-medium group-hover/row:underline group-hover/row:underline-offset-3">
          {props.model.name}
        </span>
        <Show when={readOnly()}>
          <span class="min-w-0 truncate text-[12px] text-muted max-md:hidden">
            {readOnly()}
          </span>
        </Show>
      </button>
      <span
        class={[
          "flex min-w-0 items-baseline gap-1 text-[12px] max-md:col-start-2 max-md:row-start-2",
          dim(),
        ]}
      >
        <code
          class={[
            "max-w-full shrink-0 truncate",
            duplicate() ? "text-danger" : "text-subtle max-md:text-muted",
          ]}
        >
          {exposed()}
        </code>
        <Show when={fact()}>
          <span
            class={[
              "min-w-0 truncate md:hidden",
              duplicate() ? "text-danger" : "text-muted",
            ]}
          >
            · {fact()}
          </span>
        </Show>
      </span>
      <span
        class={[
          "text-right text-[13px] tabular-nums max-md:hidden",
          props.model.context > 0 ? "text-subtle" : "text-muted",
          dim(),
        ]}
      >
        {props.model.context > 0 ? compact(props.model.context) : "Unknown"}
      </span>
      <span class="relative z-1 flex justify-end gap-0.5 max-md:col-start-3 max-md:row-span-2 max-md:row-start-1">
        <Show when={changed()}>
          <IconButton
            label={`Revert ${props.model.id}`}
            disabled={props.data.saving()}
            onClick={() => {
              props.data.revert(props.model);
            }}
          >
            <Undo2 size={14} aria-hidden="true" />
          </IconButton>
        </Show>
        {/* Quiet until the row is hovered or holds focus. A phone copies
            from the details instead. */}
        <span class="flex opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 max-md:hidden">
          <IconButton
            label={`Copy ${exposed()}`}
            onClick={() => void copy(exposed())}
          >
            <CopyIcon copied={copied()} />
          </IconButton>
        </span>
      </span>
    </li>
  );
}
