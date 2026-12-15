import { LoaderCircle } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  createConfirm,
} from "@ui-sdk/solid/alert-dialog";
import { Button } from "@ui-sdk/solid/button";
import { Show } from "solid-js";
import { DialogActions, DialogError } from "./Dialog";
import {
  button,
  confirmTitle,
  dialog,
  dialogBackdrop,
  dialogLead,
} from "./classes";

export type ConfirmDialogProps = {
  open: boolean;
  // Called for Cancel and Escape. The owner then sets open to false.
  onClose: () => void;
  // The owner does the work, then closes the dialog or sets error.
  onConfirm: () => void;
  // The question, such as "Remove this account?".
  title: JSX.Element;
  confirmLabel: string;
  cancelLabel?: string;
  // The confirm button is red, for something that cannot be undone.
  danger?: boolean;
  // The work is running: the dialog cannot be dismissed and the confirm
  // button says it is working.
  busy?: boolean;
  // Why the last attempt failed. The user can try again.
  error?: string;
  // What agreeing does.
  children?: JSX.Element;
};

// Asks before something that is hard to undo. Focus starts on Cancel.
export function ConfirmDialog(props: ConfirmDialogProps) {
  return (
    <AlertDialog
      open={props.open}
      // Refuses closing while busy here rather than through dismissible:
      // UI SDK skips returning focus when dismissible changes in the same
      // update that closes the dialog, as it does when the work finishes.
      onOpenChange={(open, details) => {
        if (open) return;
        if (props.busy === true) details.cancel();
        else props.onClose();
      }}
    >
      <AlertDialogBackdrop class={dialogBackdrop} />
      <AlertDialogContent class={dialog("xs")}>
        <AlertDialogTitle class={confirmTitle}>{props.title}</AlertDialogTitle>
        <Show when={props.children}>
          <AlertDialogDescription class={dialogLead}>
            {props.children}
          </AlertDialogDescription>
        </Show>
        <Show when={props.error}>
          {(error) => <DialogError>{error()}</DialogError>}
        </Show>
        <DialogActions>
          <AlertDialogClose
            class={button("secondary")}
            disabled={props.busy === true}
          >
            {props.cancelLabel ?? "Cancel"}
          </AlertDialogClose>
          {/* Stays focusable while busy, so focus does not fall out of the
              dialog when the press disables it. */}
          <Button
            class={button(props.danger === true ? "danger" : "primary")}
            disabled={props.busy === true}
            focusableWhenDisabled
            aria-busy={props.busy === true ? "true" : undefined}
            onClick={() => props.onConfirm()}
          >
            <Show when={props.busy}>
              <LoaderCircle size={14} class="animate-spin" aria-hidden="true" />
            </Show>
            {props.confirmLabel}
          </Button>
        </DialogActions>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export type ConfirmRequest = {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
};

const ask = createConfirm<ConfirmRequest>();

// Asks a one-off question from plain code and resolves true when the user
// agrees. Questions asked together wait their turn. Needs <Toaster /> mounted,
// which renders the dialog.
//   if (await confirm({ title: "Sign out?", confirmLabel: "Sign out" })) ...
export function confirm(request: ConfirmRequest): Promise<boolean> {
  return ask(request);
}

// Renders the questions confirm() asks. Toaster mounts it.
export function ConfirmHost() {
  return (
    <AlertDialog controller={ask.controller}>
      <AlertDialogBackdrop class={dialogBackdrop} />
      <AlertDialogContent<ConfirmRequest> class={dialog("xs")}>
        {(state) => (
          <>
            <AlertDialogTitle class={confirmTitle}>
              {state.payload?.title}
            </AlertDialogTitle>
            <Show when={state.payload?.body}>
              {(body) => (
                <AlertDialogDescription class={dialogLead}>
                  {body()}
                </AlertDialogDescription>
              )}
            </Show>
            <DialogActions>
              <AlertDialogClose class={button("secondary")}>
                {state.payload?.cancelLabel ?? "Cancel"}
              </AlertDialogClose>
              <AlertDialogClose
                class={button(
                  state.payload?.danger === true ? "danger" : "primary",
                )}
                value="confirm"
              >
                {state.payload?.confirmLabel}
              </AlertDialogClose>
            </DialogActions>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
