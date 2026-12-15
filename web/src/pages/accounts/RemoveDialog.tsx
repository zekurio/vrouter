import { createSignal } from "solid-js";
import { useWorkspace } from "../../app/workspace";
import { errorMessage } from "../../lib/api";
import { providerLabel } from "../../lib/providers";
import type { Account } from "../../lib/types";
import { ConfirmDialog } from "../../ui/Confirm";
import { Private } from "../../ui/Private";
import { toast } from "../../ui/Toast";
import { accountLabel } from "./accounts";

// Asks before an account's stored sign-in is deleted. `account` is the last
// one asked about, kept while the dialog animates out.
export function RemoveDialog(props: {
  open: boolean;
  account: Account | undefined;
  onClose: () => void;
}) {
  const workspace = useWorkspace();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  async function remove() {
    const account = props.account;
    if (!account || busy()) return;
    setBusy(true);
    setError("");
    try {
      await workspace.request("/api/accounts", "DELETE", { id: account.id });
      props.onClose();
      toast("Account removed");
      workspace.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not remove the account."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ConfirmDialog
      open={props.open}
      onClose={() => {
        setError("");
        props.onClose();
      }}
      onConfirm={() => void remove()}
      title={
        <>
          Remove{" "}
          <Private>{props.account ? accountLabel(props.account) : ""}</Private>?
        </>
      }
      confirmLabel="Remove account"
      cancelLabel="Keep account"
      danger
      busy={busy()}
      error={error()}
    >
      vrouter deletes the stored {providerLabel(props.account?.provider ?? "")}{" "}
      sign-in and stops routing requests to it. To use the account again, sign
      in from Add account.
    </ConfirmDialog>
  );
}
