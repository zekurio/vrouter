import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { errorMessage } from "../../lib/api";
import type { Account, AccountReset } from "../../lib/types";
import { useWorkspace } from "../../app/workspace";
import { Button } from "../../ui/Button";
import {
  Dialog,
  DialogActions,
  DialogError,
  DialogLead,
} from "../../ui/Dialog";
import { Private } from "../../ui/Private";
import { accountLabel, kindOf, resetKey } from "./accounts";

// The server waits up to 40 seconds for the provider to answer a reset.
const resetTimeout = 45000;

export type ResetTarget = {
  accountId: string;
  // Opens on this reset's confirmation rather than the list.
  start?: string;
};

// Lists an account's resets and spends one after a second confirmation. A
// reset cannot be undone, so nothing is sent on the first press. `account`
// is the live row, so counts follow a reload while the dialog is open.
export function ResetDialog(props: {
  open: boolean;
  // The last target, kept while the dialog animates out.
  target: ResetTarget | undefined;
  account: Account | undefined;
  onClose: () => void;
  // Called after the provider confirmed a reset.
  onUsed: () => void;
}) {
  const workspace = useWorkspace();
  // Starts over each time the dialog opens for a target.
  const [chosen, setChosen] = createSignal<string | null>(
    () => props.target?.start ?? null,
  );
  // The reset whose confirmation was turned down. Its button gets the focus
  // back.
  const [kept, setKept] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const resets = () => props.account?.resets ?? [];
  // A reset that is gone after a reload drops back to the list.
  const reset = createMemo(() => {
    const key = chosen();
    return key === null ? undefined : resets().find((r) => resetKey(r) === key);
  });
  const label = () => (props.account ? accountLabel(props.account) : "");

  let keep: HTMLElement | undefined;
  const useButtons = new Map<string, HTMLElement>();
  // The confirmation replaces the list, and with it the button that had the
  // focus: start on the choice that spends nothing. Back on the list, focus
  // returns to the reset that was turned down.
  // A reload replaces the reset object, which must not move the focus.
  const confirming = createMemo(() => reset() !== undefined);
  createEffect(
    () => ({ confirming: confirming(), back: kept() }),
    ({ confirming: shown, back }) => {
      if (shown) keep?.focus();
      else if (back !== null) useButtons.get(back)?.focus();
    },
    { defer: true },
  );

  // Set at once, so two quick presses cannot send two resets.
  let sending = false;
  async function use(r: AccountReset) {
    const account = props.account;
    if (sending || !account) return;
    sending = true;
    setBusy(true);
    setError("");
    try {
      await workspace.request(
        `/api/accounts/${encodeURIComponent(account.id)}/resets`,
        "POST",
        { grantId: r.id },
        resetTimeout,
      );
      props.onUsed();
    } catch (err) {
      setError(errorMessage(err, "Could not use the reset."));
    } finally {
      sending = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={props.open}
      onClose={() => props.onClose()}
      width="sm"
      locked={busy()}
      title={
        <Show
          when={reset()}
          fallback={
            <>
              Usage resets for <Private>{label()}</Private>
            </>
          }
        >
          {(r) => (
            <>
              Use a {kindOf(r()).phrase} on <Private>{label()}</Private>?
            </>
          )}
        </Show>
      }
    >
      <Show
        when={reset()}
        fallback={
          <>
            <DialogLead>
              A reset gives usage back right away. The limits still reset on
              their usual schedule.
            </DialogLead>
            <ul class="mt-4.5">
              <For each={resets()} keyed={resetKey}>
                {(r) => (
                  <ResetRow
                    reset={r()}
                    ref={(el) => {
                      useButtons.set(resetKey(r()), el);
                    }}
                    onUse={() => {
                      setError("");
                      setChosen(resetKey(r()));
                    }}
                  />
                )}
              </For>
            </ul>
            <DialogActions>
              <Button onClick={() => props.onClose()}>Close</Button>
            </DialogActions>
          </>
        }
      >
        {(r) => (
          <>
            <DialogLead>
              {kindOf(r()).effect} This cannot be undone.
              {r().left > 1 ? ` ${r().left - 1} will be left.` : ""}
            </DialogLead>
            <Show when={error()}>
              <DialogError>{error()}</DialogError>
            </Show>
            <DialogActions>
              <Button
                ref={(el: HTMLElement) => {
                  keep = el;
                }}
                disabled={busy()}
                onClick={() => {
                  setKept(chosen());
                  setChosen(null);
                  setError("");
                }}
              >
                Keep it
              </Button>
              <Button
                variant="primary"
                loading={busy()}
                onClick={() => void use(r())}
              >
                Use reset
              </Button>
            </DialogActions>
          </>
        )}
      </Show>
    </Dialog>
  );
}

const dateTime = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

const noteOf = (r: AccountReset) =>
  r.note === undefined || r.note === "" ? "Not usable right now." : r.note;

function ResetRow(props: {
  reset: AccountReset;
  ref: (el: HTMLElement) => void;
  onUse: () => void;
}) {
  const kind = () => kindOf(props.reset);
  return (
    <li class="flex items-center gap-4 border-t border-border py-3.5 first:border-t-0">
      <div class="min-w-0 flex-1">
        <p class="text-[14px] font-[550]">
          {kind().name}
          <span class="ml-2 text-[13px] font-normal text-muted tabular-nums">
            {props.reset.left} left
          </span>
        </p>
        <p class="mt-1 text-[13px] leading-[1.5] text-subtle">
          {kind().effect}
        </p>
        <Show when={props.reset.expiresAt}>
          {(at) => (
            <p class="mt-1 text-[12px] text-muted">
              Use by <time datetime={at()}>{dateTime(at())}</time>
            </p>
          )}
        </Show>
        <Show when={!props.reset.usable}>
          <p class="mt-1 text-[12px] leading-normal text-amber">
            {noteOf(props.reset)}
          </p>
        </Show>
      </div>
      <Button
        ref={props.ref}
        disabled={!props.reset.usable}
        onClick={() => props.onUse()}
      >
        Use
      </Button>
    </li>
  );
}
