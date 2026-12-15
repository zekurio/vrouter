import { Check, Copy } from "@lucide/solid";
import { createSignal, onSettled, Show } from "solid-js";
import { IconButton } from "./Button";
import { copyField } from "./classes";
import { copyText } from "./Toast";

// Swaps the copy icon for a check for a moment after a copy that worked.
export function useCopied(): [() => boolean, (value: string) => Promise<void>] {
  const [copied, setCopied] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onSettled(() => () => {
    clearTimeout(timer);
  });
  const copy = async (value: string) => {
    if (!(await copyText(value))) return;
    clearTimeout(timer);
    setCopied(true);
    timer = setTimeout(() => {
      setCopied(false);
    }, 1800);
  };
  return [copied, copy];
}

export function CopyIcon(props: { copied: boolean }) {
  return (
    <Show when={props.copied} fallback={<Copy size={14} aria-hidden="true" />}>
      <Check size={14} aria-hidden="true" />
    </Show>
  );
}

export type CopyFieldProps = {
  value: string;
  // Names the copy button: "Copy base URL for Claude Code".
  label: string;
  // Long values wrap by default. truncate keeps one line and ends in an
  // ellipsis; the copy button, and selecting by hand, still take all of it.
  truncate?: boolean;
  // Margins and placement.
  class?: string;
};

// A value in a recess with a copy button at its end. A click selects the
// whole value, for copying by hand when the clipboard is unavailable.
// <CopyField label="Copy key" value={secret} />
export function CopyField(props: CopyFieldProps) {
  const [copied, copy] = useCopied();
  return (
    <div class={[copyField, props.class]}>
      <code
        class={[
          "min-w-0 select-all",
          props.truncate === true ? "truncate" : "wrap-anywhere",
        ]}
      >
        {props.value}
      </code>
      <IconButton label={props.label} onClick={() => void copy(props.value)}>
        <CopyIcon copied={copied()} />
      </IconButton>
    </div>
  );
}
