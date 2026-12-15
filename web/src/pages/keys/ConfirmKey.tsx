import { createSignal } from "solid-js";
import { errorMessage } from "../../lib/api";
import { updatedKey, type APIKey, type KeyUpdate } from "../../lib/keys";
import { useWorkspace } from "../../app/workspace";
import { ConfirmDialog } from "../../ui/Confirm";
import { keepLast } from "../../ui/Dialog";
import { toast } from "../../ui/Toast";
import type { Confirm } from "./KeyRow";

// Asks before a key is revoked or deleted, neither of which can be undone,
// then does it. A failure stays in the dialog, which can try again.
export function ConfirmKey(props: {
  confirm: Confirm | null;
  onClose: () => void;
  onRevoked: (key: APIKey) => void;
  onDeleted: (id: string) => void;
}) {
  const workspace = useWorkspace();
  const asked = keepLast(() => props.confirm);
  const [busy, setBusy] = createSignal(false);
  // Each question starts without the last one's error.
  const [error, setError] = createSignal(() => {
    asked();
    return "";
  });
  const revoking = () => asked()?.action === "revoke";

  async function run() {
    const current = props.confirm;
    if (!current || busy()) return;
    const { action, key } = current;
    const path = `/api/keys/${encodeURIComponent(key.id)}`;
    setBusy(true);
    setError("");
    try {
      if (action === "revoke") {
        const result = await workspace.request<KeyUpdate>(path, "PATCH", {
          revoked: true,
        });
        props.onRevoked(updatedKey(result, key));
        toast("Key revoked");
      } else {
        await workspace.request(path, "DELETE");
        props.onDeleted(key.id);
        toast("Key deleted");
      }
      props.onClose();
      workspace.refresh();
    } catch (err) {
      setError(
        errorMessage(
          err,
          action === "revoke"
            ? "Could not revoke the key."
            : "Could not delete the key.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  const name = () => {
    const key = asked()?.key;
    return key === undefined || key.name === "" ? "this key" : key.name;
  };
  return (
    <ConfirmDialog
      open={props.confirm !== null}
      onClose={props.onClose}
      onConfirm={() => void run()}
      title={`${revoking() ? "Revoke" : "Delete"} ${name()}?`}
      confirmLabel={revoking() ? "Revoke key" : "Delete key"}
      cancelLabel="Keep key"
      danger
      busy={busy()}
      error={error()}
    >
      {revoking()
        ? "vrouter refuses new calls made with this key. Running responses finish. You can't undo this."
        : "vrouter refuses new calls made with this key. Running responses finish, and its past requests stay in the log. You can't undo this."}
    </ConfirmDialog>
  );
}
