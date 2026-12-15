import { createSignal, type Accessor } from "solid-js";
import { useWorkspace } from "../../app/workspace";
import type { Account } from "../../lib/types";
import { keepLast } from "../../ui/Dialog";
import { toast } from "../../ui/Toast";
import type { RowHandlers } from "./accounts";
import { RemoveDialog } from "./RemoveDialog";
import { ResetDialog, type ResetTarget } from "./ResetDialog";

// The dialogs a row opens, owned by the page so they outlive the row. They
// hold an account id and read the live account, so a reload while one is
// open updates it rather than closing it, and one whose account is gone
// closes.
export function createAccountDialogs(accounts: Accessor<Account[]>) {
  const workspace = useWorkspace();
  const find = (id: string | undefined) =>
    id === undefined ? undefined : accounts().find((a) => a.id === id);
  const [removing, setRemoving] = createSignal<string | null>(null);
  const [resetting, setResetting] = createSignal<ResetTarget | null>(null);
  const removed = keepLast(() => find(removing() ?? undefined));
  const reset = keepLast(() => resetting());

  const handlers: RowHandlers = {
    onRemove: (account) => {
      setRemoving(account.id);
    },
    onReset: (account, start) => {
      setResetting(
        start === undefined
          ? { accountId: account.id }
          : { accountId: account.id, start },
      );
    },
  };

  const view = () => (
    <>
      <RemoveDialog
        open={find(removing() ?? undefined) !== undefined}
        account={removed()}
        onClose={() => {
          setRemoving(null);
        }}
      />
      <ResetDialog
        open={find(resetting()?.accountId) !== undefined}
        target={reset()}
        account={find(reset()?.accountId)}
        onClose={() => {
          setResetting(null);
        }}
        onUsed={() => {
          setResetting(null);
          toast("Reset used");
          workspace.refresh();
        }}
      />
    </>
  );
  return { handlers, view };
}
