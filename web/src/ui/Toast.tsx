import { Check, TriangleAlert, X } from "@lucide/solid";
import {
  createToaster,
  Toast as ToastCard,
  ToastClose,
  ToastRegion,
  ToastTitle,
} from "@ui-sdk/solid/toast";
import { Show } from "solid-js";
import { ConfirmHost } from "./Confirm";
import { cx } from "./classes";

export type ToastOptions = {
  // The action did not work. Failures stay longer than confirmations and
  // are announced at once.
  failed?: boolean;
  // A button beside the text, such as Retry. A toast with one stays until
  // the button or the close button is used.
  action?: { label: string; run: () => void };
  // A new toast replaces one with the same id, so retrying the same thing
  // does not pile messages up. Defaults to the text.
  id?: string;
};

// What the card needs beyond the text. Kept in the toast's data, which an
// update replaces whole, so a replacement without an action loses the old one.
type Extra = { failed: boolean; action: ToastOptions["action"] | null };

// How many toasts show at once. An older one makes room for a newer one.
const visible = 3;

const toaster = createToaster<string>();
// The ids on screen, oldest first.
const shown: string[] = [];

const forget = (id: string) => {
  const at = shown.indexOf(id);
  if (at >= 0) shown.splice(at, 1);
};

// Shows a short message for something the user just did. Errors that stay
// true, or that belong to a field, a row or an open dialog, go there instead.
export function toast(text: string, options: ToastOptions = {}): void {
  const id = options.id ?? text;
  const failed = options.failed === true;
  const extra: Extra = { failed, action: options.action ?? null };
  forget(id);
  shown.push(id);
  toaster({
    id,
    title: text,
    type: failed ? "error" : "success",
    duration: options.action ? Infinity : failed ? 8000 : 4000,
    data: extra,
    onDismiss: () => forget(id),
  });
  while (shown.length > visible) {
    const oldest = shown.shift();
    if (oldest !== undefined) toaster.dismiss(oldest);
  }
}

// Copies to the clipboard and says whether it worked, in a toast.
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    toast("Copied to clipboard");
    return true;
  } catch {
    toast("Clipboard unavailable. Select and copy the text.", { failed: true });
    return false;
  }
}

type Action = NonNullable<ToastOptions["action"]>;
const isAction = (value: unknown): value is Action =>
  typeof value === "object" &&
  value !== null &&
  "label" in value &&
  typeof value.label === "string" &&
  "run" in value &&
  typeof value.run === "function";

const extraOf = (data: unknown): Extra => {
  if (typeof data !== "object" || data === null)
    return { failed: false, action: null };
  return {
    failed: "failed" in data && data.failed === true,
    action: "action" in data && isAction(data.action) ? data.action : null,
  };
};

// The stack sits at the bottom centre. The shell raises it above a phone's
// navigation bar by setting --toaster-bottom; the on-screen keyboard raises
// it too. UI SDK puts it in the top layer, above any open dialog, where it
// stays usable and does not dismiss the dialog when pressed.
const region =
  "pointer-events-none fixed top-auto left-1/2 bottom-[max(var(--toaster-bottom,calc(24px+env(safe-area-inset-bottom))),calc(var(--keyboard-inset,0px)+12px))] m-0 h-[calc(var(--toast-stack-height,0px)+(var(--toast-count,1)-1)*8px)] w-[min(480px,calc(100%-32px))] overflow-visible";

// Toasts stack upwards from the newest, each by the heights in front of it.
// A swipe moves the toast with the finger.
const card = cx(
  "pointer-events-auto absolute inset-x-0 bottom-0 mx-auto flex h-(--toast-height) w-fit max-w-full items-center gap-2.25 overflow-hidden rounded-[10px] bg-ink py-1.5 pr-1.5 pl-4 text-[13px] font-medium text-on-ink shadow-[0_6px_30px_#0003] select-none",
  "[--y:calc(-1*(var(--toast-offset)+var(--toast-index)*8px))] [translate:var(--toast-swipe-x,0px)_calc(var(--y)+var(--toast-swipe-y,0px))] transition-[translate,opacity,height] duration-200 ease-out data-starting-style:opacity-0 data-starting-style:[--y:16px] data-ending-style:opacity-0 data-swiping:transition-none",
);

// Buttons on the toast's ink fill. Phones get a full-size touch target.
const toastButton =
  "inline-flex h-8 shrink-0 items-center justify-center rounded-[7px] whitespace-nowrap hover:bg-[color-mix(in_srgb,var(--color-on-ink)_12%,transparent)] focus-visible:outline-offset-1 max-sm:h-10";

// Mounted once, at the root of the app. It also renders the questions
// confirm() asks.
export function Toaster() {
  return (
    <>
      <ToastRegion
        toaster={toaster}
        side="bottom"
        align="center"
        expanded
        maxVisible={visible}
        aria-label="Notifications"
        class={region}
      >
        {(item) => (
          <ToastCard class={card}>
            <Show
              when={extraOf(item.data).failed}
              fallback={<Check size={15} aria-hidden="true" />}
            >
              <TriangleAlert size={15} aria-hidden="true" />
            </Show>
            <ToastTitle class="min-w-0 py-1.25 wrap-break-word" />
            <Show when={extraOf(item.data).action}>
              {(action) => (
                <ToastClose
                  class={cx(toastButton, "px-2.5 underline underline-offset-3")}
                  action={() => action().run()}
                >
                  {action().label}
                </ToastClose>
              )}
            </Show>
            <ToastClose
              class={cx(toastButton, "w-8 max-sm:w-10")}
              aria-label="Dismiss"
            >
              <X size={15} aria-hidden="true" />
            </ToastClose>
          </ToastCard>
        )}
      </ToastRegion>
      <ConfirmHost />
    </>
  );
}
