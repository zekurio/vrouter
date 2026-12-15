import { X } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import {
  Dialog as Root,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/solid/dialog";
import { createMemo, Show } from "solid-js";
import {
  confirmTitle,
  cx,
  dialog,
  dialogActions,
  dialogBackdrop,
  dialogHeading,
  dialogLead,
  dialogTitle,
  iconButton,
  notice,
} from "./classes";

export type DialogWidth = "md" | "sm" | "xs";

export type DialogProps = {
  open: boolean;
  // Called for every dismissal the user asks for: Escape, a press outside,
  // the close button, Back or a swipe. The owner then sets open to false.
  onClose: () => void;
  // Names the dialog for assistive technology too.
  title: JSX.Element;
  // md for reading and forms with several parts, sm for a short form, xs for
  // a question.
  width?: DialogWidth;
  // Refuses every dismissal, for work in flight or content that cannot be
  // shown again, such as a new key's secret.
  locked?: boolean;
  // A lead paragraph under the title, read out with the title.
  description?: string;
  children?: JSX.Element;
};

// Where focus lands when a dialog opens: a field the content marks with
// autofocus, else its first field, else the dialog itself so reading starts
// at the top. The close button comes first in the tab order, so the default
// would land on it.
const firstField =
  "[autofocus], input:not([type=hidden], :disabled), textarea:not(:disabled), select:not(:disabled), [data-slot=select-trigger]:not(:disabled)";

// A modal dialog that the owner opens and closes. A phone shows it as a
// bottom sheet. The content mounts when it opens and unmounts after the exit
// animation, so content about a subject that is cleared on close reads it
// through keepLast.
export function Dialog(props: DialogProps) {
  let content: HTMLDivElement | undefined;
  return (
    <Root
      open={props.open}
      // Refuses closing while locked here rather than through dismissible:
      // UI SDK skips returning focus when dismissible changes in the same
      // update that closes the dialog, as it does when the work finishes.
      onOpenChange={(open, details) => {
        if (open) return;
        if (props.locked === true) details.cancel();
        else props.onClose();
      }}
      presentation="auto"
    >
      <DialogBackdrop class={dialogBackdrop} />
      <DialogContent
        ref={(el: HTMLDivElement) => {
          content = el;
        }}
        class={dialog(props.width ?? "md")}
        initialFocus={() =>
          content?.querySelector<HTMLElement>(firstField) ?? content
        }
      >
        <div class={dialogHeading}>
          <DialogTitle
            class={(props.width ?? "md") === "md" ? dialogTitle : confirmTitle}
          >
            {props.title}
          </DialogTitle>
          <DialogClose
            class={cx(
              iconButton(),
              "-mr-1.5",
              // The part marks itself disabled, but not with data-disabled.
              props.locked === true && "cursor-default opacity-50",
            )}
            aria-label="Close"
            disabled={props.locked === true}
          >
            <X size={17} aria-hidden="true" />
          </DialogClose>
        </div>
        <Show when={props.description}>
          {(text) => (
            <DialogDescription class={dialogLead}>{text()}</DialogDescription>
          )}
        </Show>
        {props.children}
      </DialogContent>
    </Root>
  );
}

// A paragraph under the title, for content that is not plain text.
export function DialogLead(props: { children: JSX.Element }) {
  return <p class={dialogLead}>{props.children}</p>;
}

// A failure inside the dialog, announced when it appears.
export function DialogError(props: { children: JSX.Element }) {
  return (
    <div
      class={cx(notice({ error: true, inset: true }), "mt-4.5")}
      role="alert"
    >
      {props.children}
    </div>
  );
}

// The row of buttons at the end, cancel first. On phones they share the row.
export function DialogActions(props: { children: JSX.Element }) {
  return <div class={cx(dialogActions, "mt-6")}>{props.children}</div>;
}

// The last value source gave that was not null, so a dialog's content can
// keep showing its subject while the dialog animates out:
//   const shown = keepLast(() => props.removing);
//   <Dialog open={props.removing !== null} ...>{shown()?.name}</Dialog>
export function keepLast<T>(
  source: () => T | null | undefined,
): () => T | undefined {
  return createMemo<T | undefined>((last) => source() ?? last);
}
