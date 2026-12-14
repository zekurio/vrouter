import type { LucideIcon } from "@lucide/solid";
import { dynamic, type JSX } from "@solidjs/web";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control";
import { createEffect, For, Show } from "solid-js";
import { segment, segmented, segmentIndicator } from "./classes";
import { TooltipScope, TooltipTrigger } from "./Tooltip";

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  // A muted number after the label, such as how many rows the choice shows.
  count?: number;
  icon?: LucideIcon;
};

export type SegmentedProps<T extends string> = {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  // The accessible name of the group, such as "Filter by provider".
  label: string;
  // Inside a panel or dialog: the recess takes the well colour.
  inset?: boolean;
  size?: "md" | "sm";
  // Takes its container's width and shares it between the options.
  fill?: boolean;
  // Shows only each option's icon; the label names it and shows as a
  // tooltip. Every option needs an icon.
  iconOnly?: boolean;
};

type Shape = { size: "md" | "sm"; fill: boolean; iconOnly: boolean };

function OptionContent<T extends string>(props: {
  option: SegmentedOption<T>;
  iconOnly: boolean;
}) {
  return (
    <>
      <Show when={props.option.icon}>
        {(icon) => {
          const Icon = dynamic(icon);
          return <Icon size={props.iconOnly ? 15 : 14} aria-hidden="true" />;
        }}
      </Show>
      <Show when={!props.iconOnly}>{props.option.label}</Show>
      <Show when={props.option.count !== undefined}>
        <span class="font-normal text-muted tabular-nums">
          {props.option.count}
        </span>
      </Show>
    </>
  );
}

function Option<T extends string>(props: {
  option: SegmentedOption<T>;
  shape: Shape;
}): JSX.Element {
  const classes = () => segment(props.shape.size, props.shape.fill);
  return (
    <Show
      when={props.shape.iconOnly}
      fallback={
        <SegmentedControlItem value={props.option.value} class={classes()}>
          <OptionContent option={props.option} iconOnly={false} />
        </SegmentedControlItem>
      }
    >
      <TooltipScope content={props.option.label} type="label">
        <SegmentedControlItem
          value={props.option.value}
          class={classes()}
          render={(trigger) => <TooltipTrigger {...trigger} />}
        >
          <OptionContent option={props.option} iconOnly />
        </SegmentedControlItem>
      </TooltipScope>
    </Show>
  );
}

// Scrolls a control that overflows so its chosen option is in view, without
// scrolling the page around it.
function revealChecked(root: HTMLElement) {
  const item = root.querySelector<HTMLElement>("[data-checked]");
  if (!item || root.scrollWidth <= root.clientWidth) return;
  const start = item.offsetLeft - 12;
  const end = item.offsetLeft + item.offsetWidth + 12 - root.clientWidth;
  if (start < root.scrollLeft)
    root.scrollTo({ left: start, behavior: "smooth" });
  else if (end > root.scrollLeft)
    root.scrollTo({ left: end, behavior: "smooth" });
}

// One choice from a few, as a row of options in a recess with the chosen one
// lifted. Arrow keys move the choice, and Tab enters on the chosen option.
// <Segmented label="Chart interval" value={interval()} onChange={setInterval} options={intervals} inset />
export function Segmented<T extends string>(props: SegmentedProps<T>) {
  let root: HTMLDivElement | undefined;
  const shape = (): Shape => ({
    size: props.size ?? "md",
    fill: props.fill === true,
    iconOnly: props.iconOnly === true,
  });
  createEffect(
    () => props.value,
    () => {
      // After UI SDK has moved data-checked to the new option.
      const frame = requestAnimationFrame(() => {
        if (root) revealChecked(root);
      });
      return () => cancelAnimationFrame(frame);
    },
  );
  return (
    <SegmentedControl
      ref={(el: HTMLDivElement) => {
        root = el;
      }}
      aria-label={props.label}
      value={props.value}
      onValueChange={(next) => {
        if (next !== null) props.onChange(next);
      }}
      class={segmented(props.inset === true, props.fill === true)}
    >
      <SegmentedControlIndicator class={segmentIndicator} />
      <For each={props.options}>
        {(option) => <Option option={option} shape={shape()} />}
      </For>
    </SegmentedControl>
  );
}
