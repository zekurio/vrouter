import { Check } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import {
  Menu as Root,
  MenuCheckboxItem as CheckboxItemPart,
  MenuContent as ContentPart,
  MenuGroup as GroupPart,
  MenuGroupLabel,
  MenuItem as ItemPart,
  MenuItemIcon,
  MenuItemIndicator,
  MenuRadioGroup as RadioGroupPart,
  MenuRadioItem as RadioItemPart,
  MenuSeparator as SeparatorPart,
  MenuTrigger as TriggerPart,
  type MenuProps,
} from "@ui-sdk/solid/menu";
import { omit, Show } from "solid-js";
import { cx } from "./classes";

// Parts take every UI SDK prop except the styling ones, which the kit owns.
type Unstyled<P> = Omit<P, "class" | "style" | "render">;

// A menu of actions and settings. A touch phone shows it as a bottom sheet.
export function Menu(props: MenuProps) {
  return <Root presentation="auto" {...props} />;
}

// The button that opens the menu. It brings its own look, usually
// iconButton() with an aria-label.
export const MenuTrigger = TriggerPart;

const content = cx(
  "min-w-56 max-w-[calc(100vw-24px)] max-h-(--available-height) overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-1.5 text-text shadow-[0_12px_40px_#0008] outline-none [--color-well:var(--color-field)] light:shadow-[0_12px_32px_#0000001f]",
  "not-data-[presentation=sheet]:origin-(--transform-origin) not-data-[presentation=sheet]:transition-[opacity,scale] not-data-[presentation=sheet]:duration-150 not-data-[presentation=sheet]:ease-out not-data-[presentation=sheet]:data-starting-style:scale-96 not-data-[presentation=sheet]:data-starting-style:opacity-0 not-data-[presentation=sheet]:data-ending-style:opacity-0",
  "data-[presentation=sheet]:w-full data-[presentation=sheet]:max-w-none data-[presentation=sheet]:rounded-b-none data-[presentation=sheet]:border-x-0 data-[presentation=sheet]:border-b-0 data-[presentation=sheet]:px-2 data-[presentation=sheet]:pt-2 data-[presentation=sheet]:pb-[max(8px,env(safe-area-inset-bottom))]",
);

// The list of items. Defaults to opening below the trigger, 6px away; pass
// align="end" for a trigger at the right edge.
export function MenuContent(
  props: Unstyled<Parameters<typeof ContentPart>[0]>,
) {
  return <ContentPart sideOffset={6} {...props} class={content} />;
}

// Rows are 34px tall, 44px in a sheet, where a finger picks them.
const row = (danger: boolean) =>
  cx(
    "flex min-h-8.5 w-full cursor-default items-center gap-2.5 rounded-[7px] px-2.5 text-left text-[13px] outline-none select-none data-highlighted:bg-chip light:data-highlighted:bg-control data-disabled:opacity-50 in-data-[presentation=sheet]:min-h-11 in-data-[presentation=sheet]:text-[14px]",
    danger ? "text-danger" : "text-subtle data-highlighted:text-text",
  );
const icon = "inline-flex text-muted in-data-danger:text-danger";
// The check at the end of a chosen setting.
const indicator = "ml-auto inline-flex pl-2 text-accent";

function ItemIcon(props: { icon: JSX.Element | undefined }) {
  return (
    <Show when={props.icon}>
      <MenuItemIcon class={icon}>{props.icon}</MenuItemIcon>
    </Show>
  );
}

export type MenuItemProps = Omit<
  Unstyled<Parameters<typeof ItemPart>[0]>,
  "children"
> & {
  children: JSX.Element;
  // A decorative icon before the text, such as a Lucide icon at size 16.
  icon?: JSX.Element;
  // Red, for an action that removes something.
  danger?: boolean;
  // Renders the item as a link. Enter follows it like a click.
  href?: string;
};

// An action. Choosing it closes the menu.
export function MenuItem(props: MenuItemProps) {
  const rest = omit(props, "icon", "danger", "href", "children");
  return (
    <ItemPart
      {...rest}
      class={row(props.danger === true)}
      data-danger={props.danger === true ? "" : undefined}
      {...(props.href === undefined
        ? {}
        : {
            render: (link: JSX.HTMLAttributes<HTMLAnchorElement>) => (
              // oxlint-disable-next-line jsx-a11y/anchor-has-content -- the item's label arrives in link.children
              <a {...link} href={props.href} />
            ),
          })}
    >
      <ItemIcon icon={props.icon} />
      {props.children}
    </ItemPart>
  );
}

export type MenuCheckboxItemProps = Omit<
  Unstyled<Parameters<typeof CheckboxItemPart>[0]>,
  "children"
> & { icon?: JSX.Element; children: JSX.Element };

// A setting that is on or off. The menu stays open when it is toggled.
export function MenuCheckboxItem(props: MenuCheckboxItemProps) {
  const rest = omit(props, "icon", "children");
  return (
    <CheckboxItemPart {...rest} class={row(false)}>
      <ItemIcon icon={props.icon} />
      {props.children}
      <MenuItemIndicator class={indicator}>
        <Check size={15} aria-hidden="true" />
      </MenuItemIndicator>
    </CheckboxItemPart>
  );
}

// One choice among several, each a MenuRadioItem. Put a MenuLabel first to
// name the group.
export function MenuRadioGroup<T extends string>(
  props: Unstyled<Parameters<typeof RadioGroupPart<T>>[0]>,
) {
  return <RadioGroupPart<T> {...props} />;
}

export type MenuRadioItemProps = Omit<
  Unstyled<Parameters<typeof RadioItemPart>[0]>,
  "children"
> & { icon?: JSX.Element; children: JSX.Element };

export function MenuRadioItem(props: MenuRadioItemProps) {
  const rest = omit(props, "icon", "children");
  return (
    <RadioItemPart {...rest} class={row(false)}>
      <ItemIcon icon={props.icon} />
      {props.children}
      <MenuItemIndicator class={indicator}>
        <Check size={15} aria-hidden="true" />
      </MenuItemIndicator>
    </RadioItemPart>
  );
}

// Items that belong together, named by a MenuLabel inside.
export function MenuGroup(props: Unstyled<Parameters<typeof GroupPart>[0]>) {
  return <GroupPart {...props} />;
}

// Names the group or radio group it sits in.
export function MenuLabel(props: { children: JSX.Element }) {
  return (
    <MenuGroupLabel class="px-2.5 pt-1.5 pb-1 text-[12px] text-muted">
      {props.children}
    </MenuGroupLabel>
  );
}

export function MenuSeparator() {
  return <SeparatorPart class="-mx-1.5 my-1.5 h-px bg-border" />;
}
