import { createMemo, createSignal, Show } from "solid-js";
import { errorMessage, isStale } from "../../lib/api";
import {
  expiryText,
  parseExpiry,
  updatedKey,
  type APIKey,
  type KeyUpdate,
} from "../../lib/keys";
import { useWorkspace } from "../../app/workspace";
import { Button } from "../../ui/Button";
import { Dialog, DialogActions, DialogError, keepLast } from "../../ui/Dialog";
import { TextField } from "../../ui/Field";
import { toast } from "../../ui/Toast";
import { KeySummary, NewKeySecret } from "./KeyDialogParts";
import { ExpiryField } from "./ExpiryField";

// What the dialog is open for. Each opening is a new object, which resets
// the form; a null target creates a key.
export type Editor = { target: APIKey | null };

// Creates a key or edits one. After a create it shows the secret, which
// exists only in this dialog's state until it next opens.
export function KeyDialog(props: {
  editor: Editor | null;
  onSaved: (key: APIKey) => void;
  onClose: () => void;
}) {
  const workspace = useWorkspace();
  const shown = keepLast(() => props.editor);
  const target = () => shown()?.target ?? null;
  // Seeds that start again whenever the dialog opens for something new.
  const fresh =
    <T,>(value: () => T) =>
    () => {
      shown();
      return value();
    };
  const [name, setName] = createSignal(fresh(() => target()?.name ?? ""));
  const stored = () => expiryText(target()?.expiresAt);
  const [expiry, setExpiry] = createSignal(fresh(stored));
  const [saving, setSaving] = createSignal(fresh(() => false));
  const [error, setError] = createSignal(fresh(() => ""));
  const [secret, setSecret] = createSignal(fresh(() => ""));
  // An untouched field keeps the stored expiry, which may already have passed.
  const expiresAt = createMemo(() =>
    expiry() === stored()
      ? { value: target()?.expiresAt ?? null }
      : parseExpiry(expiry()),
  );
  const expiryError = () => {
    const parsed = expiresAt();
    return "error" in parsed ? parsed.error : undefined;
  };

  async function save() {
    const parsed = expiresAt();
    const trimmed = name().trim();
    if (saving() || !trimmed || "error" in parsed) return;
    const key = target();
    setSaving(true);
    setError("");
    const body = { name: trimmed, expiresAt: parsed.value };
    try {
      if (key) {
        const result = await workspace.request<KeyUpdate>(
          `/api/keys/${encodeURIComponent(key.id)}`,
          "PATCH",
          body,
        );
        props.onSaved(updatedKey(result, key));
        toast("Key updated");
        props.onClose();
      } else {
        const result = await workspace.request<{
          key: APIKey;
          secret: string;
        }>("/api/keys", "POST", body);
        props.onSaved(result.key);
        setSecret(result.secret);
      }
      workspace.refresh();
    } catch (err) {
      if (isStale(err)) return;
      setError(
        errorMessage(
          err,
          key ? "Could not save the key." : "Could not create the key.",
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const title = () => {
    if (secret()) return "Copy your new key";
    const key = target();
    return key ? `Edit ${key.name || "key"}` : "Create an API key";
  };

  // One dialog for both views, so it stays open when the secret replaces
  // the form. The secret cannot be shown again, so only Done closes it.
  return (
    <Dialog
      open={props.editor !== null}
      onClose={props.onClose}
      title={title()}
      width="sm"
      locked={secret() !== "" || saving()}
    >
      <Show
        when={secret()}
        fallback={
          <>
            <Show when={target()}>
              {(key) => <KeySummary apiKey={key()} />}
            </Show>
            <form
              class="mt-5 flex flex-col gap-4.5"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <TextField
                label="Name"
                value={name()}
                onInput={(value) => {
                  setName(value);
                }}
                placeholder="Who or what uses this key"
                maxlength={64}
                required
                autofocus
                disabled={saving()}
              />
              <ExpiryField
                value={expiry()}
                onInput={(value) => {
                  setExpiry(value);
                }}
                error={expiryError()}
                disabled={saving()}
              />
              <Show when={error()}>
                {(message) => <DialogError>{message()}</DialogError>}
              </Show>
              <DialogActions>
                <Button disabled={saving()} onClick={props.onClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  loading={saving()}
                  disabled={!name().trim() || expiryError() !== undefined}
                >
                  {target() ? "Save changes" : "Create key"}
                </Button>
              </DialogActions>
            </form>
          </>
        }
      >
        {(value) => <NewKeySecret secret={value()} onDone={props.onClose} />}
      </Show>
    </Dialog>
  );
}
