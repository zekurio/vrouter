import { Check, ChevronDown } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import {
  Select as Root,
  SelectContent,
  SelectItem,
  SelectItemIcon,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  SelectValueIcon,
} from "@ui-sdk/solid/select";
import { createMemo, For, Show } from "solid-js";
import { cx } from "./classes";

export type SelectOption<T extends string> = {
  value: T;
  label: string;
  disabled?: boolean;
  // A small mark before the label, such as a provider's brand. The trigger
  // shows the chosen option's mark too.
  icon?: JSX.Element;
  // Muted text at the end of the row, such as a count.
  hint?: string;
};

export type SelectProps<T extends string> = {
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  // The accessible name. It is not drawn, so the context must make the
  // choice clear.
  label: string;
  size?: "md" | "sm";
  // Margins and placement only.
  class?: string;
};

// The kit's secondary control: a filled button with the chosen label and a
// chevron. Phones get the full touch height.
const trigger = (size: "md" | "sm") =>
  cx(
    "group inline-flex max-w-full items-center gap-2 rounded-lg bg-control font-medium whitespace-nowrap text-text hover:not-data-disabled:bg-chip data-open:bg-chip data-disabled:opacity-50 max-sm:h-10",
    size === "md"
      ? "h-8 pr-2 pl-3 text-[13px]"
      : "h-7 pr-1.5 pl-2.5 text-[12.5px]",
  );

const content = cx(
  "min-w-(--anchor-width) max-w-[calc(100vw-24px)] max-h-[min(var(--available-height),320px)] overflow-y-auto overscroll-contain rounded-[10px] border border-line bg-surface p-1 text-text shadow-[0_12px_40px_#0008] outline-none light:shadow-[0_12px_32px_#0000001f]",
  "not-data-[presentation=sheet]:origin-(--transform-origin) not-data-[presentation=sheet]:transition-[opacity,scale] not-data-[presentation=sheet]:duration-150 not-data-[presentation=sheet]:ease-out not-data-[presentation=sheet]:data-starting-style:scale-96 not-data-[presentation=sheet]:data-starting-style:opacity-0 not-data-[presentation=sheet]:data-ending-style:opacity-0",
  "data-[presentation=sheet]:max-h-(--available-height) data-[presentation=sheet]:w-full data-[presentation=sheet]:max-w-none data-[presentation=sheet]:rounded-b-none data-[presentation=sheet]:rounded-t-2xl data-[presentation=sheet]:border-x-0 data-[presentation=sheet]:border-b-0 data-[presentation=sheet]:px-2 data-[presentation=sheet]:pt-2 data-[presentation=sheet]:pb-[max(8px,env(safe-area-inset-bottom))]",
);

const row =
  "flex min-h-8 cursor-default items-center gap-2.5 rounded-[7px] pr-2 pl-2.5 text-[13px] whitespace-nowrap text-subtle outline-none select-none data-highlighted:bg-chip data-highlighted:text-text data-selected:text-text data-disabled:opacity-50 light:data-highlighted:bg-control in-data-[presentation=sheet]:min-h-11 in-data-[presentation=sheet]:text-[14px]";

// Picks one value from a short list. A touch phone shows the list as a
// bottom sheet. Typing a label's first letters picks it, open or closed.
export function Select<T extends string>(props: SelectProps<T>) {
  // The labels UI SDK shows in the trigger and matches when typing.
  const items = createMemo(() =>
    props.options.map((option) => ({
      value: option.value,
      label: option.label,
      disabled: option.disabled === true,
    })),
  );
  return (
    <Root<T>
      items={items()}
      value={props.value}
      onValueChange={(value) => {
        if (value !== null && value !== props.value) props.onChange(value);
      }}
      presentation="auto"
    >
      <SelectLabel class="sr-only">{props.label}</SelectLabel>
      <SelectTrigger class={cx(trigger(props.size ?? "md"), props.class)}>
        <SelectValueIcon class="inline-flex empty:hidden" />
        {/* Every label shares one grid cell, so the width fits the longest
            and does not jump when the choice changes. The cell may shrink,
            so a long label is cut short instead of widening the page. */}
        <span class="grid min-w-0 grid-cols-[minmax(0,1fr)] overflow-hidden text-left">
          <For each={props.options}>
            {(option) => (
              <span class="invisible [grid-area:1/1]" aria-hidden="true">
                {option.label}
              </span>
            )}
          </For>
          <SelectValue class="truncate [grid-area:1/1]" />
        </span>
        <ChevronDown
          size={14}
          class="text-muted transition-transform duration-150 ease-out group-data-open:rotate-180"
          aria-hidden="true"
        />
      </SelectTrigger>
      <SelectContent class={content} sideOffset={6}>
        <For each={props.options}>
          {(option) => (
            <SelectItem<T>
              value={option.value}
              label={option.label}
              disabled={option.disabled === true}
              class={row}
            >
              <Show when={option.icon}>
                <SelectItemIcon class="inline-flex">
                  {option.icon}
                </SelectItemIcon>
              </Show>
              <span class="min-w-0 flex-1 truncate">{option.label}</span>
              <Show when={option.hint}>
                <span class="text-[12px] text-muted">{option.hint}</span>
              </Show>
              <SelectItemIndicator
                keepMounted
                class="inline-flex text-accent not-data-selected:invisible"
              >
                <Check size={13} aria-hidden="true" />
              </SelectItemIndicator>
            </SelectItem>
          )}
        </For>
      </SelectContent>
    </Root>
  );
}
