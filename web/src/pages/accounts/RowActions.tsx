import { Ellipsis, LogIn, RotateCcw, Trash2 } from "@lucide/solid";
import { createMemo, Show } from "solid-js";
import { useWorkspace } from "../../app/workspace";
import type { Account } from "../../lib/types";
import { Button } from "../../ui/Button";
import { cx, iconButton } from "../../ui/classes";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "../../ui/Menu";
import {
  needsSignIn,
  outOfQuota,
  resetKey,
  usableResets,
  type RowHandlers,
} from "./accounts";

type Props = {
  account: Account;
  // Requests route through it.
  on: boolean;
  // The account's name, for the controls' labels.
  name: string;
  handlers: RowHandlers;
};

// The one action a row in trouble needs, in view, then the menu of the rare
// ones. A healthy row shows the menu alone.
export function RowActions(props: Props) {
  const workspace = useWorkspace();
  const reconnect = () => {
    workspace.openConnect({
      provider: props.account.provider,
      accountId: props.account.id,
    });
  };
  // Straight to the confirmation when only one reset can be used.
  const useReset = () => {
    const usable = usableResets(props.account);
    const [only] = usable;
    props.handlers.onReset(
      props.account,
      usable.length === 1 && only ? resetKey(only) : undefined,
    );
  };
  const fix = createMemo(() => {
    const a = props.account;
    if (needsSignIn(a)) return "reconnect";
    if (props.on && outOfQuota(a) && usableResets(a).length > 0) return "reset";
    return null;
  });
  return (
    <>
      <Show when={fix() === "reconnect"}>
        <Button aria-label={`Reconnect ${props.name}`} onClick={reconnect}>
          <LogIn size={14} aria-hidden="true" /> Reconnect
        </Button>
      </Show>
      <Show when={fix() === "reset"}>
        <Button aria-label={`Use a reset on ${props.name}`} onClick={useReset}>
          <RotateCcw size={14} aria-hidden="true" /> Use reset
        </Button>
      </Show>
      <RowMenu {...props} onReconnect={reconnect} />
    </>
  );
}

function RowMenu(props: Props & { onReconnect: () => void }) {
  const canReconnect = () => props.account.reconnectable === true;
  const holdsResets = () => (props.account.resets ?? []).length > 0;
  return (
    <Menu>
      <MenuTrigger
        class={cx(iconButton(), "data-open:bg-hover data-open:text-text")}
        aria-label={`Actions for ${props.name}`}
      >
        <Ellipsis size={16} aria-hidden="true" />
      </MenuTrigger>
      <MenuContent align="end">
        <Show when={canReconnect()}>
          <MenuItem
            icon={<LogIn size={16} />}
            onSelect={() => {
              props.onReconnect();
            }}
          >
            Reconnect
          </MenuItem>
        </Show>
        <Show when={holdsResets()}>
          <MenuItem
            icon={<RotateCcw size={16} />}
            onSelect={() => {
              props.handlers.onReset(props.account);
            }}
          >
            Use a reset
          </MenuItem>
        </Show>
        <Show when={canReconnect() || holdsResets()}>
          <MenuSeparator />
        </Show>
        <MenuItem
          icon={<Trash2 size={16} />}
          danger
          onSelect={() => {
            props.handlers.onRemove(props.account);
          }}
        >
          Remove
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
