import type { JSX } from "@solidjs/web";
import {
  Button as SdkButton,
  type ButtonProps as SdkButtonProps,
} from "@ui-sdk/solid/button";
import { omit } from "solid-js";
import {
  button,
  iconButton,
  textButton,
  type ButtonSize,
  type ButtonVariant,
  type IconButtonSize,
} from "./classes";
import { Spinner } from "./Spinner";
import { TooltipScope, TooltipTrigger } from "./Tooltip";

// Props the kit sets itself. class stays, for margins and placement only.
type Owned =
  | "class"
  | "style"
  | "render"
  | "children"
  | "disabled"
  | "focusableWhenDisabled";

type Common = {
  disabled?: boolean;
  // Margins and placement. The look comes from variant and size.
  class?: string;
};

export type ButtonProps = Omit<SdkButtonProps, Owned> &
  Common & {
    variant?: ButtonVariant;
    size?: ButtonSize;
    // Work started elsewhere is running: the label gives way to a spinner,
    // the width holds, presses do nothing and focus stays. An onClick that
    // returns a Promise gets the same on its own while the Promise runs.
    loading?: boolean;
    children: JSX.Element;
  };

const ownProps = [
  "variant",
  "size",
  "loading",
  "disabled",
  "class",
  "children",
] as const;

// While busy, from `loading` or a pending onClick, UI SDK or the kit sets
// aria-busy. The content keeps its box, so the button keeps its width.
function Content(props: { children: JSX.Element }) {
  return (
    <>
      <span class="contents group-aria-busy:invisible">{props.children}</span>
      <Spinner class="absolute inset-0 m-auto hidden group-aria-busy:block" />
    </>
  );
}

// <Button variant="primary" onClick={save}>Save</Button>
export function Button(props: ButtonProps) {
  const rest = omit(props, ...ownProps);
  return (
    <SdkButton
      {...rest}
      // A busy button is disabled but stays focusable, so focus is not lost
      // while it works. A plain disabled one leaves the tab order.
      disabled={props.disabled === true || props.loading === true}
      focusableWhenDisabled={props.loading === true}
      aria-busy={props.loading === true ? "true" : undefined}
      class={[
        "group",
        button(props.variant ?? "secondary", props.size ?? "md"),
        props.class,
      ]}
    >
      <Content>{props.children}</Content>
    </SdkButton>
  );
}

export type LinkButtonProps = Common & {
  href: string;
  // Opens in a new tab, without giving the page a handle on this one.
  external?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: JSX.Element;
};

// A link that looks like a button. UI SDK keeps it a real <a>, so middle
// click and "open in new tab" work, and a disabled one cannot navigate.
// <LinkButton href="/docs" external>Docs</LinkButton>
export function LinkButton(props: LinkButtonProps) {
  return (
    <SdkButton
      disabled={props.disabled ?? false}
      class={button(props.variant ?? "secondary", props.size ?? "md")}
      render={(link) => (
        <a
          {...link}
          class={[link["class"], props.class]}
          href={props.href}
          target={props.external === true ? "_blank" : undefined}
          rel={props.external === true ? "noopener noreferrer" : undefined}
        >
          {link["children"]}
        </a>
      )}
    >
      {props.children}
    </SdkButton>
  );
}

export type IconButtonProps = Omit<SdkButtonProps, Owned | "aria-label"> &
  Common & {
    // The accessible name, also shown as a tooltip on hover and focus.
    label: string;
    size?: IconButtonSize;
    // Turns red on hover, for remove and revoke.
    danger?: boolean;
    loading?: boolean;
    // One icon, such as <RefreshCw size={16} />.
    children: JSX.Element;
  };

// <IconButton label="Refresh" onClick={reload}><RefreshCw size={16} /></IconButton>
export function IconButton(props: IconButtonProps) {
  const rest = omit(
    props,
    "label",
    "size",
    "danger",
    "loading",
    "disabled",
    "class",
    "children",
  );
  return (
    // The tooltip names the button, so it has no aria-label of its own and
    // screen readers do not hear the name twice.
    <TooltipScope content={props.label} type="label">
      <SdkButton
        {...rest}
        // Disabled or busy, it stays focusable with aria-disabled, so the
        // tooltip that names it is still reachable from the keyboard.
        disabled={props.disabled === true || props.loading === true}
        focusableWhenDisabled
        aria-busy={props.loading === true ? "true" : undefined}
        class={[
          "group",
          iconButton(props.size ?? "md", props.danger === true),
          props.class,
        ]}
        render={(trigger) => <TooltipTrigger {...trigger} />}
      >
        <Content>{props.children}</Content>
      </SdkButton>
    </TooltipScope>
  );
}

export type TextButtonProps = Omit<SdkButtonProps, Owned> &
  Common & { children: JSX.Element };

// The quiet inline action, such as "Show all" under a list.
// <TextButton onClick={showAll}>Show all</TextButton>
export function TextButton(props: TextButtonProps) {
  const rest = omit(props, "disabled", "class", "children");
  return (
    <SdkButton
      {...rest}
      disabled={props.disabled ?? false}
      class={[textButton, props.class]}
    >
      {props.children}
    </SdkButton>
  );
}
