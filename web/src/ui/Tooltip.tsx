import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";
import {
  TooltipContent,
  Tooltip as TooltipRoot,
  TooltipTrigger,
} from "@ui-sdk/solid/tooltip";

// The props a trigger spreads onto its element: the ARIA link to the tip, the
// pointer and focus listeners, and a ref.
export type TriggerProps = Record<string, unknown>;

type TipOptions = {
  // A few words of plain text. Never the only place something essential is
  // said: touch screens have no hover, so a tap only presses the trigger.
  content: string;
  side?: "top" | "bottom" | "left" | "right";
  // "label" when the tip is the trigger's name, as for a button with only an
  // icon. By default it names a trigger without a name and describes one
  // that has one.
  type?: "label" | "description";
  disabled?: boolean;
};

export type TooltipProps = TipOptions & {
  // The one trigger element. Spread the props onto it last: they carry
  // listeners, so a handler of the same name written after them would
  // replace the tooltip's.
  children: (trigger: TriggerProps) => JSX.Element;
};

// A small dark chip. The light theme inverts it, dark on the pale page.
const chip =
  "max-w-[min(280px,calc(100vw-24px))] origin-(--transform-origin) rounded-md bg-chip px-2 py-1 text-[12px] leading-[1.4] font-medium text-text shadow-[0_4px_16px_#0006] ring-1 ring-line transition-[opacity,scale] duration-100 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-instant:transition-none data-starting-style:scale-95 data-starting-style:opacity-0 light:bg-ink light:text-on-ink light:ring-0";

// The tooltip around a trigger the caller renders with TooltipTrigger. The kit
// uses it where another UI SDK part is the trigger, so that part's own
// handlers and state stay first: <Button render={(p) => <TooltipTrigger {...p} />} />.
export function TooltipScope(props: TipOptions & { children: JSX.Element }) {
  // type and disabled pass through only when set, so UI SDK's own guess of
  // label or description stays the default.
  const options = omit(props, "content", "side", "children");
  return (
    <TooltipRoot delay={300} {...options}>
      {props.children}
      <TooltipContent class={chip} side={props.side ?? "top"} sideOffset={6}>
        {props.content}
      </TooltipContent>
    </TooltipRoot>
  );
}

export { TooltipTrigger };

// Any element as the trigger, through a render function, so a link or a
// custom control is the one focus stop rather than sitting inside a second
// button.
export function Tooltip(props: TooltipProps) {
  const options = omit(props, "children");
  return (
    <TooltipScope {...options}>
      <TooltipTrigger render={(trigger) => props.children(trigger)} />
    </TooltipScope>
  );
}
