import { createSignal } from "solid-js";
import { useWorkspace } from "../../app/workspace";
import { errorMessage } from "../../lib/api";
import type { Account } from "../../lib/types";
import { toast } from "../../ui/Toast";

// Whether requests route through an account, and saving a change to it.
export function createRouting(account: () => Account, name: () => string) {
  const workspace = useWorkspace();
  // A position that was saved, held until a reload replaces the state it was
  // saved in, since that state still says the old one.
  const [saved, setSaved] = createSignal<{ on: boolean; key: string } | null>(
    null,
  );
  const [busy, setBusy] = createSignal(false);
  const on = () => {
    const held = saved();
    return held !== null && held.key === workspace.reloadKey()
      ? held.on
      : account().status !== "disabled";
  };

  // A switch that could not be saved stays where it was. The toast names the
  // account, since the row may have scrolled away, and Retry asks for the
  // same position again.
  async function route(next: boolean): Promise<void> {
    if (busy() || on() === next) return;
    const { id } = account();
    const who = name();
    setBusy(true);
    try {
      await workspace.request("/api/accounts", "PATCH", { id, enabled: next });
      setSaved({ on: next, key: workspace.reloadKey() });
      toast(next ? "Account enabled" : "Account disabled", {
        id: `toggle-${id}`,
      });
      workspace.refresh();
    } catch (err) {
      toast(
        `${who} is still ${next ? "disabled" : "enabled"}. ${errorMessage(err, "Could not update the account.")}`,
        {
          failed: true,
          id: `toggle-${id}`,
          action: { label: "Retry", run: () => void route(next) },
        },
      );
    } finally {
      setBusy(false);
    }
  }

  return { on, busy, route };
}
